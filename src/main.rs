use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::Utc;
use futures_util::future::join_all;
use hmac::{Hmac, Mac};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::Sha256;
use std::{
    collections::HashMap,
    env, fs,
    path::{Component, Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::sync::RwLock;
use tower_http::compression::CompressionLayer;
use url::Url;
use uuid::Uuid;

type HmacSha256 = Hmac<Sha256>;

const SESSION_COOKIE: &str = "cp_session";
const STATE_COOKIE: &str = "cp_oauth_state";
const PING_CACHE_TTL_SECS: u64 = 60;

#[derive(Clone)]
struct AppState {
    port: u16,
    public_dir: PathBuf,
    data_dir: PathBuf,
    session_secret: String,
    started_at: Instant,
    http_client: reqwest::Client,
    json_cache: Arc<RwLock<HashMap<String, CachedJson>>>,
    ping_cache: Arc<RwLock<Option<CachedPing>>>,
}

#[derive(Clone)]
struct CachedJson {
    mtime: SystemTime,
    value: Value,
}

#[derive(Clone)]
struct CachedPing {
    fetched_at: Instant,
    payload: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SessionPayload {
    name: String,
    provider: String,
    #[serde(default)]
    avatar: String,
    #[serde(default, rename = "profileUrl")]
    profile_url: String,
    exp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StatePayload {
    nonce: String,
    provider: String,
    exp: i64,
}

#[derive(Debug, Deserialize)]
struct OAuthCallbackQuery {
    code: Option<String>,
    state: Option<String>,
}

#[derive(Debug, Deserialize)]
struct VisitBody {
    #[serde(rename = "type")]
    visit_type: Option<String>,
    #[serde(rename = "projectId")]
    project_id: Option<String>,
}

#[derive(Debug, Deserialize)]
struct NoteBody {
    message: Option<String>,
}

fn to_hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut s, "{:02x}", b);
    }
    s
}

fn random_hex(len_bytes: usize) -> String {
    let mut buf = vec![0u8; len_bytes];
    rand::rngs::OsRng.fill_bytes(&mut buf);
    to_hex(&buf)
}

fn load_dot_env(base_dir: &Path) {
    let env_path = base_dir.join(".env");
    if let Ok(contents) = fs::read_to_string(env_path) {
        for raw_line in contents.lines() {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if let Some(eq) = line.find('=') {
                if eq == 0 {
                    continue;
                }
                let key = line[..eq].trim();
                let mut val = line[eq + 1..].trim();
                if (val.starts_with('"') && val.ends_with('"') && val.len() >= 2)
                    || (val.starts_with('\'') && val.ends_with('\'') && val.len() >= 2)
                {
                    val = &val[1..val.len() - 1];
                }
                if env::var(key).is_err() {
                    env::set_var(key, val);
                }
            }
        }
    }
}

fn get_session_secret(data_dir: &Path) -> String {
    if let Ok(secret) = env::var("SESSION_SECRET") {
        if secret.len() >= 16 {
            return secret;
        }
    }
    let secret_file = data_dir.join(".session_secret");
    if let Ok(saved) = fs::read_to_string(&secret_file) {
        let trimmed = saved.trim();
        if trimmed.len() >= 32 {
            return trimmed.to_string();
        }
    }
    let generated = random_hex(32);
    let _ = fs::write(&secret_file, &generated);
    generated
}

fn sign_token<T: Serialize>(secret: &str, payload: &T) -> Option<String> {
    let raw = serde_json::to_vec(payload).ok()?;
    let data = URL_SAFE_NO_PAD.encode(raw);
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).ok()?;
    mac.update(data.as_bytes());
    let sig = URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());
    Some(format!("{}.{}", data, sig))
}

fn verify_token<T: for<'de> Deserialize<'de>>(secret: &str, token: &str) -> Option<T> {
    let (data, sig) = token.split_once('.')?;
    let sig_bytes = URL_SAFE_NO_PAD.decode(sig).ok()?;
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).ok()?;
    mac.update(data.as_bytes());
    mac.verify_slice(&sig_bytes).ok()?;
    let raw = URL_SAFE_NO_PAD.decode(data).ok()?;
    serde_json::from_slice(&raw).ok()
}

fn parse_cookies(headers: &HeaderMap) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Some(val) = headers.get(header::COOKIE).and_then(|v| v.to_str().ok()) {
        for part in val.split(';') {
            if let Some((k, v)) = part.split_once('=') {
                map.insert(k.trim().to_string(), v.trim().to_string());
            }
        }
    }
    map
}

fn get_request_host(headers: &HeaderMap, port: u16) -> String {
    let raw = headers
        .get("x-forwarded-host")
        .or_else(|| headers.get(header::HOST))
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let host = raw.split(',').next().unwrap_or("").trim();
    if host.is_empty() {
        format!("localhost:{}", port)
    } else {
        host.to_string()
    }
}

fn is_local_or_ip(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    if h.starts_with("localhost") || h.starts_with("127.0.0.1") {
        return true;
    }
    let host_no_port = h.split(':').next().unwrap_or("");
    let parts: Vec<&str> = host_no_port.split('.').collect();
    parts.len() == 4 && parts.iter().all(|p| p.parse::<u8>().is_ok())
}

fn get_request_proto(headers: &HeaderMap, port: u16) -> &'static str {
    if let Some(xf) = headers.get("x-forwarded-proto").and_then(|v| v.to_str().ok()) {
        if xf.split(',').next().unwrap_or("").trim().eq_ignore_ascii_case("https") {
            return "https";
        }
    }
    let host = get_request_host(headers, port);
    if !is_local_or_ip(&host) {
        "https"
    } else {
        "http"
    }
}

fn get_base_url(headers: &HeaderMap, port: u16) -> String {
    if let Ok(base) = env::var("PUBLIC_BASE_URL") {
        let trimmed = base.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    let proto = get_request_proto(headers, port);
    let host = get_request_host(headers, port);
    format!("{}://{}", proto, host)
}

fn build_cookie(name: &str, value: &str, headers: &HeaderMap, port: u16, max_age: i64) -> String {
    let secure = if get_request_proto(headers, port) == "https" {
        "; Secure"
    } else {
        ""
    };
    format!(
        "{}={}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}{}",
        name, value, max_age, secure
    )
}

fn get_session_user(state: &AppState, headers: &HeaderMap) -> Option<SessionPayload> {
    let cookies = parse_cookies(headers);
    let token = cookies.get(SESSION_COOKIE)?;
    let payload: SessionPayload = verify_token(&state.session_secret, token)?;
    if payload.exp > 0 && Utc::now().timestamp_millis() > payload.exp {
        return None;
    }
    if payload.name.is_empty() || payload.provider.is_empty() {
        return None;
    }
    Some(payload)
}

fn oauth_providers() -> Value {
    let github = env::var("GITHUB_CLIENT_ID").map(|v| !v.is_empty()).unwrap_or(false)
        && env::var("GITHUB_CLIENT_SECRET").map(|v| !v.is_empty()).unwrap_or(false);
    let google = env::var("GOOGLE_CLIENT_ID").map(|v| !v.is_empty()).unwrap_or(false)
        && env::var("GOOGLE_CLIENT_SECRET").map(|v| !v.is_empty()).unwrap_or(false);
    json!({ "github": github, "google": google })
}

fn redirect_with_cookies(location: &str, cookies: Vec<String>) -> Response {
    let mut res = Response::new(axum::body::Body::empty());
    *res.status_mut() = StatusCode::FOUND;
    if let Ok(loc) = HeaderValue::from_str(location) {
        res.headers_mut().insert(header::LOCATION, loc);
    }
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    for c in cookies {
        if let Ok(cv) = HeaderValue::from_str(&c) {
            res.headers_mut().append(header::SET_COOKIE, cv);
        }
    }
    res
}

async fn read_json_cached(state: &AppState, filename: &str, fallback: Value) -> Value {
    let path = state.data_dir.join(filename);
    let mtime = match fs::metadata(&path).and_then(|m| m.modified()) {
        Ok(t) => t,
        Err(_) => return fallback,
    };

    {
        let cache = state.json_cache.read().await;
        if let Some(entry) = cache.get(filename) {
            if entry.mtime == mtime {
                return entry.value.clone();
            }
        }
    }

    let raw = match tokio::fs::read_to_string(&path).await {
        Ok(s) => s,
        Err(_) => return fallback,
    };
    let parsed: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return fallback,
    };

    let mut cache = state.json_cache.write().await;
    cache.insert(
        filename.to_string(),
        CachedJson {
            mtime,
            value: parsed.clone(),
        },
    );
    parsed
}

async fn write_json_atomic(state: &AppState, filename: &str, value: &Value) -> Result<(), String> {
    let path = state.data_dir.join(filename);
    let tmp = state.data_dir.join(format!("{}.tmp", filename));
    let raw = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    tokio::fs::write(&tmp, raw).await.map_err(|e| e.to_string())?;
    tokio::fs::rename(&tmp, &path).await.map_err(|e| e.to_string())?;
    let mtime = fs::metadata(&path)
        .and_then(|m| m.modified())
        .unwrap_or_else(|_| SystemTime::now());
    let mut cache = state.json_cache.write().await;
    cache.insert(
        filename.to_string(),
        CachedJson {
            mtime,
            value: value.clone(),
        },
    );
    Ok(())
}

fn read_linux_mem_info() -> (f64, f64, f64) {
    let Ok(content) = fs::read_to_string("/proc/meminfo") else {
        return (0.0, 0.0, 0.0);
    };
    let mut total_kb: u64 = 0;
    let mut avail_kb: u64 = 0;
    for line in content.lines() {
        if let Some(rest) = line.strip_prefix("MemTotal:") {
            total_kb = rest.split_whitespace().next().and_then(|s| s.parse().ok()).unwrap_or(0);
        } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
            avail_kb = rest.split_whitespace().next().and_then(|s| s.parse().ok()).unwrap_or(0);
        }
    }
    if total_kb == 0 {
        return (0.0, 0.0, 0.0);
    }
    let used_kb = total_kb.saturating_sub(avail_kb);
    let total_gb = (total_kb as f64) / (1024.0 * 1024.0);
    let used_gb = (used_kb as f64) / (1024.0 * 1024.0);
    let pct = (used_kb as f64 / total_kb as f64) * 100.0;
    (
        (used_gb * 100.0).round() / 100.0,
        (total_gb * 100.0).round() / 100.0,
        (pct * 10.0).round() / 10.0,
    )
}

fn read_process_rss_mb() -> f64 {
    let Ok(content) = fs::read_to_string("/proc/self/status") else {
        return 0.0;
    };
    for line in content.lines() {
        if let Some(rest) = line.strip_prefix("VmRSS:") {
            if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<f64>().ok()) {
                return ((kb / 1024.0) * 10.0).round() / 10.0;
            }
        }
    }
    0.0
}

fn read_load_avg_1m() -> f64 {
    fs::read_to_string("/proc/loadavg")
        .ok()
        .and_then(|s| s.split_whitespace().next().and_then(|v| v.parse::<f64>().ok()))
        .map(|v| (v * 100.0).round() / 100.0)
        .unwrap_or(0.0)
}

fn get_system_status(state: &AppState) -> Value {
    let (used_gb, total_gb, used_pct) = read_linux_mem_info();
    let rss_mb = read_process_rss_mb();
    let cpus = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    let hostname = fs::read_to_string("/etc/hostname")
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| "vps".to_string());

    json!({
        "hostname": hostname,
        "platform": format!("{} {}", env::consts::OS, env::consts::ARCH),
        "runtime": "rust-axum",
        "nodeVersion": "rust-native",
        "cpuCount": cpus,
        "loadAvg1m": read_load_avg_1m(),
        "uptimeSeconds": state.started_at.elapsed().as_secs(),
        "memory": {
            "processRssMb": rss_mb,
            "systemUsedGb": used_gb,
            "systemTotalGb": total_gb,
            "systemUsedPercent": used_pct
        },
        "timestamp": Utc::now().to_rfc3339()
    })
}

fn json_no_store(status: StatusCode, body: Value) -> Response {
    let mut res = (status, Json(body)).into_response();
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

async fn api_hub(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let profile = read_json_cached(&state, "profile.json", json!({})).await;
    let projects = read_json_cached(&state, "projects.json", json!([])).await;
    let analytics = read_json_cached(
        &state,
        "analytics.json",
        json!({ "totalViews": 0, "demoClicks": {} }),
    )
    .await;
    let notes = read_json_cached(&state, "notes.json", json!([])).await;

    let user = get_session_user(&state, &headers).map(|u| {
        json!({
            "name": u.name,
            "provider": u.provider,
            "avatar": u.avatar,
            "profileUrl": u.profile_url
        })
    });

    json_no_store(
        StatusCode::OK,
        json!({
            "profile": profile,
            "projects": projects,
            "analytics": analytics,
            "notes": notes,
            "auth": {
                "user": user,
                "providers": oauth_providers()
            },
            "status": get_system_status(&state)
        }),
    )
}

async fn api_status(State(state): State<AppState>) -> Response {
    json_no_store(StatusCode::OK, get_system_status(&state))
}

async fn api_auth_me(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let user = get_session_user(&state, &headers).map(|u| {
        json!({
            "name": u.name,
            "provider": u.provider,
            "avatar": u.avatar,
            "profileUrl": u.profile_url
        })
    });
    json_no_store(
        StatusCode::OK,
        json!({
            "user": user,
            "providers": oauth_providers()
        }),
    )
}

async fn api_auth_logout(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let mut res = json_no_store(StatusCode::OK, json!({ "ok": true }));
    let cookie = build_cookie(SESSION_COOKIE, "", &headers, state.port, 0);
    if let Ok(cv) = HeaderValue::from_str(&cookie) {
        res.headers_mut().insert(header::SET_COOKIE, cv);
    }
    res
}

async fn auth_github(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let Ok(client_id) = env::var("GITHUB_CLIENT_ID") else {
        return redirect_with_cookies("/?auth_error=github_not_configured#testimoni", vec![]);
    };
    if client_id.is_empty() || env::var("GITHUB_CLIENT_SECRET").unwrap_or_default().is_empty() {
        return redirect_with_cookies("/?auth_error=github_not_configured#testimoni", vec![]);
    }
    let nonce = random_hex(16);
    let st = StatePayload {
        nonce: nonce.clone(),
        provider: "github".to_string(),
        exp: Utc::now().timestamp_millis() + 10 * 60 * 1000,
    };
    let Some(state_token) = sign_token(&state.session_secret, &st) else {
        return redirect_with_cookies("/?auth_error=github_failed#testimoni", vec![]);
    };
    let callback = format!("{}/auth/github/callback", get_base_url(&headers, state.port));
    let mut auth_url = Url::parse("https://github.com/login/oauth/authorize").unwrap();
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("redirect_uri", &callback)
        .append_pair("scope", "read:user")
        .append_pair("state", &nonce);

    redirect_with_cookies(
        auth_url.as_str(),
        vec![build_cookie(STATE_COOKIE, &state_token, &headers, state.port, 600)],
    )
}

async fn auth_github_callback(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<OAuthCallbackQuery>,
) -> Response {
    let clear_state = build_cookie(STATE_COOKIE, "", &headers, state.port, 0);
    let cookies = parse_cookies(&headers);
    let saved: Option<StatePayload> = cookies
        .get(STATE_COOKIE)
        .and_then(|t| verify_token(&state.session_secret, t));

    let (Some(code), Some(state_param), Some(saved_state)) = (q.code, q.state, saved) else {
        return redirect_with_cookies("/?auth_error=invalid_state#testimoni", vec![clear_state]);
    };
    if saved_state.provider != "github"
        || saved_state.nonce != state_param
        || Utc::now().timestamp_millis() > saved_state.exp
    {
        return redirect_with_cookies("/?auth_error=invalid_state#testimoni", vec![clear_state]);
    }

    let client_id = env::var("GITHUB_CLIENT_ID").unwrap_or_default();
    let client_secret = env::var("GITHUB_CLIENT_SECRET").unwrap_or_default();
    let callback = format!("{}/auth/github/callback", get_base_url(&headers, state.port));

    let token_res = state
        .http_client
        .post("https://github.com/login/oauth/access_token")
        .header(header::ACCEPT, "application/json")
        .form(&[
            ("client_id", client_id.as_str()),
            ("client_secret", client_secret.as_str()),
            ("code", code.as_str()),
            ("redirect_uri", callback.as_str()),
        ])
        .send()
        .await;

    let access_token = match token_res {
        Ok(r) => r
            .json::<Value>()
            .await
            .ok()
            .and_then(|v| v.get("access_token").and_then(|t| t.as_str()).map(String::from)),
        Err(_) => None,
    };

    let Some(access_token) = access_token else {
        return redirect_with_cookies(
            "/?auth_error=github_token_failed#testimoni",
            vec![clear_state],
        );
    };

    let user_json = state
        .http_client
        .get("https://api.github.com/user")
        .header(header::AUTHORIZATION, format!("Bearer {}", access_token))
        .header(header::ACCEPT, "application/json")
        .send()
        .await
        .ok();

    let gh: Value = match user_json {
        Some(r) => r.json().await.unwrap_or(json!({})),
        None => json!({}),
    };

    let display_name = gh
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .or_else(|| gh.get("login").and_then(|v| v.as_str()))
        .unwrap_or("")
        .trim()
        .chars()
        .take(60)
        .collect::<String>();

    if display_name.is_empty() {
        return redirect_with_cookies(
            "/?auth_error=github_profile_failed#testimoni",
            vec![clear_state],
        );
    }

    let session = SessionPayload {
        name: display_name,
        provider: "github".to_string(),
        avatar: gh
            .get("avatar_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        profile_url: gh
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        exp: Utc::now().timestamp_millis() + 7 * 24 * 60 * 60 * 1000,
    };

    let Some(session_token) = sign_token(&state.session_secret, &session) else {
        return redirect_with_cookies("/?auth_error=github_failed#testimoni", vec![clear_state]);
    };

    redirect_with_cookies(
        "/?auth=ok#testimoni",
        vec![
            clear_state,
            build_cookie(
                SESSION_COOKIE,
                &session_token,
                &headers,
                state.port,
                7 * 24 * 60 * 60,
            ),
        ],
    )
}

async fn auth_google(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let Ok(client_id) = env::var("GOOGLE_CLIENT_ID") else {
        return redirect_with_cookies("/?auth_error=google_not_configured#testimoni", vec![]);
    };
    if client_id.is_empty() || env::var("GOOGLE_CLIENT_SECRET").unwrap_or_default().is_empty() {
        return redirect_with_cookies("/?auth_error=google_not_configured#testimoni", vec![]);
    }
    let nonce = random_hex(16);
    let st = StatePayload {
        nonce: nonce.clone(),
        provider: "google".to_string(),
        exp: Utc::now().timestamp_millis() + 10 * 60 * 1000,
    };
    let Some(state_token) = sign_token(&state.session_secret, &st) else {
        return redirect_with_cookies("/?auth_error=google_failed#testimoni", vec![]);
    };
    let callback = format!("{}/auth/google/callback", get_base_url(&headers, state.port));
    let mut auth_url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("redirect_uri", &callback)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid profile email")
        .append_pair("state", &nonce)
        .append_pair("prompt", "select_account");

    redirect_with_cookies(
        auth_url.as_str(),
        vec![build_cookie(STATE_COOKIE, &state_token, &headers, state.port, 600)],
    )
}

async fn auth_google_callback(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<OAuthCallbackQuery>,
) -> Response {
    let clear_state = build_cookie(STATE_COOKIE, "", &headers, state.port, 0);
    let cookies = parse_cookies(&headers);
    let saved: Option<StatePayload> = cookies
        .get(STATE_COOKIE)
        .and_then(|t| verify_token(&state.session_secret, t));

    let (Some(code), Some(state_param), Some(saved_state)) = (q.code, q.state, saved) else {
        return redirect_with_cookies("/?auth_error=invalid_state#testimoni", vec![clear_state]);
    };
    if saved_state.provider != "google"
        || saved_state.nonce != state_param
        || Utc::now().timestamp_millis() > saved_state.exp
    {
        return redirect_with_cookies("/?auth_error=invalid_state#testimoni", vec![clear_state]);
    }

    let client_id = env::var("GOOGLE_CLIENT_ID").unwrap_or_default();
    let client_secret = env::var("GOOGLE_CLIENT_SECRET").unwrap_or_default();
    let callback = format!("{}/auth/google/callback", get_base_url(&headers, state.port));

    let token_res = state
        .http_client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", client_id.as_str()),
            ("client_secret", client_secret.as_str()),
            ("code", code.as_str()),
            ("redirect_uri", callback.as_str()),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await;

    let access_token = match token_res {
        Ok(r) => r
            .json::<Value>()
            .await
            .ok()
            .and_then(|v| v.get("access_token").and_then(|t| t.as_str()).map(String::from)),
        Err(_) => None,
    };

    let Some(access_token) = access_token else {
        return redirect_with_cookies(
            "/?auth_error=google_token_failed#testimoni",
            vec![clear_state],
        );
    };

    let user_json = state
        .http_client
        .get("https://www.googleapis.com/oauth2/v3/userinfo")
        .header(header::AUTHORIZATION, format!("Bearer {}", access_token))
        .send()
        .await
        .ok();

    let gg: Value = match user_json {
        Some(r) => r.json().await.unwrap_or(json!({})),
        None => json!({}),
    };

    let display_name = gg
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .or_else(|| gg.get("given_name").and_then(|v| v.as_str()))
        .or_else(|| gg.get("email").and_then(|v| v.as_str()))
        .unwrap_or("")
        .trim()
        .chars()
        .take(60)
        .collect::<String>();

    if display_name.is_empty() {
        return redirect_with_cookies(
            "/?auth_error=google_profile_failed#testimoni",
            vec![clear_state],
        );
    }

    let session = SessionPayload {
        name: display_name,
        provider: "google".to_string(),
        avatar: gg
            .get("picture")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        profile_url: String::new(),
        exp: Utc::now().timestamp_millis() + 7 * 24 * 60 * 60 * 1000,
    };

    let Some(session_token) = sign_token(&state.session_secret, &session) else {
        return redirect_with_cookies("/?auth_error=google_failed#testimoni", vec![clear_state]);
    };

    redirect_with_cookies(
        "/?auth=ok#testimoni",
        vec![
            clear_state,
            build_cookie(
                SESSION_COOKIE,
                &session_token,
                &headers,
                state.port,
                7 * 24 * 60 * 60,
            ),
        ],
    )
}

async fn api_ping(State(state): State<AppState>) -> Response {
    {
        let cache = state.ping_cache.read().await;
        if let Some(entry) = cache.as_ref() {
            if entry.fetched_at.elapsed() < Duration::from_secs(PING_CACHE_TTL_SECS) {
                return json_no_store(StatusCode::OK, entry.payload.clone());
            }
        }
    }

    let projects = read_json_cached(&state, "projects.json", json!([])).await;
    let local_base = format!("http://127.0.0.1:{}", state.port);
    let list = projects.as_array().cloned().unwrap_or_default();

    let futures = list.into_iter().filter_map(|proj| {
        let id = proj.get("id")?.as_str()?.to_string();
        let demo_url = proj.get("demoUrl")?.as_str()?.to_string();
        let client = state.http_client.clone();
        let resolved = if demo_url.starts_with('/') {
            format!("{}{}", local_base, demo_url)
        } else {
            demo_url
        };
        Some(async move {
            let start = Instant::now();
            let res = client
                .head(&resolved)
                .timeout(Duration::from_millis(4500))
                .send()
                .await;
            let ms = start.elapsed().as_millis().max(1) as u64;
            let val = match res {
                Ok(r) => {
                    let code = r.status().as_u16();
                    json!({
                        "ok": (200..400).contains(&code),
                        "statusCode": code,
                        "latencyMs": ms
                    })
                }
                Err(e) => {
                    let err_label = if e.is_timeout() { "Timeout" } else { "Unreachable" };
                    json!({
                        "ok": false,
                        "statusCode": if e.is_timeout() { 408 } else { 0 },
                        "latencyMs": ms,
                        "error": err_label
                    })
                }
            };
            (id, val)
        })
    });

    let results_vec = join_all(futures).await;
    let mut results_map = serde_json::Map::new();
    for (id, val) in results_vec {
        results_map.insert(id, val);
    }

    let payload = json!({
        "checkedAt": Utc::now().to_rfc3339(),
        "results": Value::Object(results_map)
    });

    let mut cache = state.ping_cache.write().await;
    *cache = Some(CachedPing {
        fetched_at: Instant::now(),
        payload: payload.clone(),
    });

    json_no_store(StatusCode::OK, payload)
}

async fn api_visit(State(state): State<AppState>, Json(body): Json<VisitBody>) -> Response {
    let mut analytics = read_json_cached(
        &state,
        "analytics.json",
        json!({ "totalViews": 0, "demoClicks": {} }),
    )
    .await;

    if body.visit_type.as_deref() == Some("demo") {
        if let Some(pid) = body.project_id.as_deref() {
            if !pid.is_empty() && pid.len() <= 64 {
                if !analytics.get("demoClicks").map(|v| v.is_object()).unwrap_or(false) {
                    analytics["demoClicks"] = json!({});
                }
                let prev = analytics["demoClicks"]
                    .get(pid)
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                analytics["demoClicks"][pid] = json!(prev + 1);
            }
        }
    } else {
        let prev = analytics.get("totalViews").and_then(|v| v.as_u64()).unwrap_or(0);
        analytics["totalViews"] = json!(prev + 1);
    }

    if let Err(err) = write_json_atomic(&state, "analytics.json", &analytics).await {
        return json_no_store(StatusCode::INTERNAL_SERVER_ERROR, json!({ "error": err }));
    }
    json_no_store(StatusCode::OK, analytics)
}

async fn api_notes_post(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<NoteBody>,
) -> Response {
    let Some(user) = get_session_user(&state, &headers) else {
        return json_no_store(
            StatusCode::UNAUTHORIZED,
            json!({ "error": "Login dengan Google atau GitHub diperlukan untuk mengirim testimoni." }),
        );
    };

    let message: String = body
        .message
        .unwrap_or_default()
        .trim()
        .chars()
        .take(280)
        .collect();

    if message.is_empty() {
        return json_no_store(
            StatusCode::BAD_REQUEST,
            json!({ "error": "Ulasan atau rekomendasi wajib diisi." }),
        );
    }

    let existing = read_json_cached(&state, "notes.json", json!([])).await;
    let mut notes = existing.as_array().cloned().unwrap_or_default();
    let entry = json!({
        "id": Uuid::new_v4().to_string(),
        "author": user.name,
        "provider": user.provider,
        "avatar": user.avatar,
        "profileUrl": user.profile_url,
        "message": message,
        "createdAt": Utc::now().to_rfc3339()
    });
    notes.insert(0, entry.clone());
    notes.truncate(50);

    let updated = Value::Array(notes);
    if let Err(err) = write_json_atomic(&state, "notes.json", &updated).await {
        return json_no_store(StatusCode::INTERNAL_SERVER_ERROR, json!({ "error": err }));
    }

    json_no_store(
        StatusCode::CREATED,
        json!({ "note": entry, "notes": updated }),
    )
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "application/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "ico" => "image/x-icon",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

async fn serve_static(
    State(state): State<AppState>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
) -> Response {
    if method != Method::GET && method != Method::HEAD {
        return json_no_store(
            StatusCode::METHOD_NOT_ALLOWED,
            json!({ "error": "Method Not Allowed" }),
        );
    }

    let raw_path = uri.path();
    let mapped = match raw_path {
        "/" => "/index.html",
        "/resume" | "/resume/" => "/resume.html",
        "/privacy" | "/privacy/" => "/privacy.html",
        other => other,
    };

    let rel = Path::new(mapped.trim_start_matches('/'));
    for comp in rel.components() {
        if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
            return (StatusCode::FORBIDDEN, "Forbidden").into_response();
        }
    }

    let full_path = state.public_dir.join(rel);
    let Ok(meta) = tokio::fs::metadata(&full_path).await else {
        return (StatusCode::NOT_FOUND, "Not Found").into_response();
    };
    if !meta.is_file() {
        return (StatusCode::NOT_FOUND, "Not Found").into_response();
    }

    let mtime_secs = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let etag = format!("W/\"{:x}-{:x}\"", meta.len(), mtime_secs);

    let ext = full_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let cache_ctrl = if ext == "html" {
        "no-cache"
    } else {
        "public, max-age=300"
    };

    if let Some(inm) = headers.get(header::IF_NONE_MATCH).and_then(|v| v.to_str().ok()) {
        if inm.trim() == etag {
            let mut res = Response::new(axum::body::Body::empty());
            *res.status_mut() = StatusCode::NOT_MODIFIED;
            res.headers_mut()
                .insert(header::ETAG, HeaderValue::from_str(&etag).unwrap());
            res.headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache_ctrl));
            return res;
        }
    }

    let Ok(bytes) = tokio::fs::read(&full_path).await else {
        return (StatusCode::INTERNAL_SERVER_ERROR, "Read Error").into_response();
    };

    let content_type = mime_for_ext(&ext);
    let body = if method == Method::HEAD {
        axum::body::Body::empty()
    } else {
        axum::body::Body::from(bytes)
    };

    let mut res = Response::new(body);
    *res.status_mut() = StatusCode::OK;
    res.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache_ctrl));
    if let Ok(ev) = HeaderValue::from_str(&etag) {
        res.headers_mut().insert(header::ETAG, ev);
    }
    res
}

#[tokio::main]
async fn main() {
    let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    load_dot_env(&cwd);

    let port: u16 = env::var("PORT")
        .or_else(|_| env::var("SERVER_PORT"))
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3000);
    let host = env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());

    let public_dir = cwd.join("public");
    let data_dir = cwd.join("data");
    let session_secret = get_session_secret(&data_dir);

    let http_client = reqwest::Client::builder()
        .user_agent("cut-and-paste-hub-rust/1.0")
        .timeout(Duration::from_secs(8))
        .build()
        .expect("Failed to build HTTP client");

    let state = AppState {
        port,
        public_dir,
        data_dir,
        session_secret,
        started_at: Instant::now(),
        http_client,
        json_cache: Arc::new(RwLock::new(HashMap::new())),
        ping_cache: Arc::new(RwLock::new(None)),
    };

    let app = Router::new()
        .route("/api/hub", get(api_hub))
        .route("/api/status", get(api_status))
        .route("/api/ping", get(api_ping))
        .route("/api/visit", post(api_visit))
        .route("/api/notes", post(api_notes_post))
        .route("/api/auth/me", get(api_auth_me))
        .route("/api/auth/logout", post(api_auth_logout))
        .route("/auth/github", get(auth_github))
        .route("/auth/github/callback", get(auth_github_callback))
        .route("/auth/google", get(auth_google))
        .route("/auth/google/callback", get(auth_google_callback))
        .fallback(serve_static)
        .layer(CompressionLayer::new().gzip(true))
        .with_state(state);

    let addr = format!("{}:{}", host, port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("Failed to bind TCP listener");
    println!("CUT & PASTE Portfolio Hub (Rust) running at http://{}", addr);

    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("Server error");
}
