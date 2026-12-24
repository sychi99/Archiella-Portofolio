'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');

function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  try {
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore optional .env read errors
  }
}

loadDotEnv();

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const secretFile = path.join(DATA_DIR, '.session_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = getSessionSecret();
const SESSION_COOKIE = 'cp_session';
const STATE_COOKIE = 'cp_oauth_state';

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function signPayload(obj) {
  const data = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getRequestHost(req) {
  return String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
    .split(',')[0]
    .trim();
}

function getRequestProto(req) {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (xfProto === 'https') return 'https';
  const host = getRequestHost(req).toLowerCase();
  const isLocalOrIp =
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(host);
  if (!isLocalOrIp) return 'https';
  return req.socket && req.socket.encrypted ? 'https' : 'http';
}

function getBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) {
    return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  }
  return `${getRequestProto(req)}://${getRequestHost(req)}`;
}

function buildCookie(name, value, req, maxAgeSeconds) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (typeof maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${maxAgeSeconds}`);
  }
  if (getRequestProto(req) === 'https') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const payload = verifyPayload(cookies[SESSION_COOKIE]);
  if (!payload || !payload.name || !payload.provider) return null;
  return {
    name: String(payload.name),
    provider: String(payload.provider),
    avatar: payload.avatar ? String(payload.avatar) : '',
    profileUrl: payload.profileUrl ? String(payload.profileUrl) : ''
  };
}

function getOAuthProviders() {
  return {
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
  };
}

function httpsRequestJson(urlString, options = {}, bodyStr = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlString);
    const req = https.request(
      u,
      {
        method: options.method || 'GET',
        timeout: 8000,
        headers: {
          'User-Agent': 'cut-and-paste-hub/1.0',
          Accept: 'application/json',
          ...(options.headers || {})
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            const json = JSON.parse(text);
            resolve({ statusCode: res.statusCode, data: json });
          } catch {
            resolve({ statusCode: res.statusCode, data: { raw: text } });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('OAuth upstream timeout'));
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function redirect(res, location, cookies = []) {
  const headers = { Location: location, 'Cache-Control': 'no-store' };
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(302, headers);
  res.end();
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function readJson(filename, fallback) {
  const filePath = path.join(DATA_DIR, filename);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(filename, data) {
  const filePath = path.join(DATA_DIR, filename);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function parseBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function getSystemStatus() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const procMem = process.memoryUsage();
  const load = os.loadavg();

  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.arch()}`,
    nodeVersion: process.version,
    cpuCount: os.cpus().length,
    loadAvg1m: Number(load[0].toFixed(2)),
    uptimeSeconds: Math.floor(process.uptime()),
    memory: {
      processRssMb: Number((procMem.rss / (1024 * 1024)).toFixed(1)),
      systemUsedGb: Number((usedMem / (1024 ** 3)).toFixed(2)),
      systemTotalGb: Number((totalMem / (1024 ** 3)).toFixed(2)),
      systemUsedPercent: Number(((usedMem / totalMem) * 100).toFixed(1))
    },
    timestamp: new Date().toISOString()
  };
}

function pingUrl(targetUrl, localBase) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    let resolvedUrl;
    try {
      resolvedUrl = targetUrl.startsWith('/')
        ? new URL(targetUrl, localBase)
        : new URL(targetUrl);
    } catch {
      resolve({ ok: false, statusCode: 0, latencyMs: 0, error: 'Invalid URL' });
      return;
    }

    const client = resolvedUrl.protocol === 'https:' ? https : http;
    const req = client.request(
      resolvedUrl,
      {
        method: 'HEAD',
        timeout: 4500,
        headers: { 'User-Agent': 'cut-and-paste-hub/1.0' }
      },
      (res) => {
        res.resume();
        const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 400,
          statusCode: res.statusCode,
          latencyMs: Math.max(1, Math.round(elapsedMs))
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: 408, latencyMs: 4000, error: 'Timeout' });
    });

    req.on('error', (err) => {
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
      resolve({
        ok: false,
        statusCode: 0,
        latencyMs: Math.round(elapsedMs),
        error: err.code || 'Unreachable'
      });
    });

    req.end();
  });
}

function serveStatic(req, res, pathname) {
  let safePath = pathname === '/' ? '/index.html' : pathname;
  if (safePath === '/resume' || safePath === '/resume/') {
    safePath = '/resume.html';
  } else if (safePath === '/privacy' || safePath === '/privacy/') {
    safePath = '/privacy.html';
  }
  const resolved = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(resolved);
    stream.pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || `127.0.0.1:${PORT}`}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (pathname === '/api/hub' && req.method === 'GET') {
    const profile = readJson('profile.json', {});
    const projects = readJson('projects.json', []);
    const analytics = readJson('analytics.json', { totalViews: 0, demoClicks: {} });
    const notes = readJson('notes.json', []);
    sendJson(res, 200, {
      profile,
      projects,
      analytics,
      notes,
      auth: {
        user: getSessionUser(req),
        providers: getOAuthProviders()
      },
      status: getSystemStatus()
    });
    return;
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    sendJson(res, 200, {
      user: getSessionUser(req),
      providers: getOAuthProviders()
    });
    return;
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': buildCookie(SESSION_COOKIE, '', req, 0)
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === '/auth/github' && req.method === 'GET') {
    const providers = getOAuthProviders();
    if (!providers.github) {
      redirect(res, '/?auth_error=github_not_configured#testimoni');
      return;
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const stateToken = signPayload({ nonce, provider: 'github', exp: Date.now() + 10 * 60 * 1000 });
    const callbackUrl = `${getBaseUrl(req)}/auth/github/callback`;
    const authUrl = new URL('https://github.com/login/oauth/authorize');
    authUrl.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', callbackUrl);
    authUrl.searchParams.set('scope', 'read:user');
    authUrl.searchParams.set('state', nonce);
    redirect(res, authUrl.toString(), [buildCookie(STATE_COOKIE, stateToken, req, 600)]);
    return;
  }

  if (pathname === '/auth/github/callback' && req.method === 'GET') {
    try {
      const code = urlObj.searchParams.get('code');
      const stateParam = urlObj.searchParams.get('state');
      const cookies = parseCookies(req);
      const savedState = verifyPayload(cookies[STATE_COOKIE]);
      if (!code || !stateParam || !savedState || savedState.provider !== 'github' || savedState.nonce !== stateParam) {
        redirect(res, '/?auth_error=invalid_state#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
        return;
      }

      const callbackUrl = `${getBaseUrl(req)}/auth/github/callback`;
      const tokenBody = new URLSearchParams({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: callbackUrl
      }).toString();

      const tokenRes = await httpsRequestJson(
        'https://github.com/login/oauth/access_token',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(tokenBody)
          }
        },
        tokenBody
      );

      const accessToken = tokenRes.data && tokenRes.data.access_token;
      if (!accessToken) {
        redirect(res, '/?auth_error=github_token_failed#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
        return;
      }

      const userRes = await httpsRequestJson('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const gh = userRes.data || {};
      const displayName = String(gh.name || gh.login || '').trim().slice(0, 60);
      if (!displayName) {
        redirect(res, '/?auth_error=github_profile_failed#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
        return;
      }

      const sessionToken = signPayload({
        name: displayName,
        provider: 'github',
        avatar: gh.avatar_url || '',
        profileUrl: gh.html_url || '',
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000
      });

      redirect(res, '/?auth=ok#testimoni', [
        buildCookie(STATE_COOKIE, '', req, 0),
        buildCookie(SESSION_COOKIE, sessionToken, req, 7 * 24 * 60 * 60)
      ]);
    } catch {
      redirect(res, '/?auth_error=github_failed#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
    }
    return;
  }

  if (pathname === '/auth/google' && req.method === 'GET') {
    const providers = getOAuthProviders();
    if (!providers.google) {
      redirect(res, '/?auth_error=google_not_configured#testimoni');
      return;
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const stateToken = signPayload({ nonce, provider: 'google', exp: Date.now() + 10 * 60 * 1000 });
    const callbackUrl = `${getBaseUrl(req)}/auth/google/callback`;
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', callbackUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid profile email');
    authUrl.searchParams.set('state', nonce);
    authUrl.searchParams.set('prompt', 'select_account');
    redirect(res, authUrl.toString(), [buildCookie(STATE_COOKIE, stateToken, req, 600)]);
    return;
  }

  if (pathname === '/auth/google/callback' && req.method === 'GET') {
    try {
      const code = urlObj.searchParams.get('code');
      const stateParam = urlObj.searchParams.get('state');
      const cookies = parseCookies(req);
      const savedState = verifyPayload(cookies[STATE_COOKIE]);
      if (!code || !stateParam || !savedState || savedState.provider !== 'google' || savedState.nonce !== stateParam) {
        redirect(res, '/?auth_error=invalid_state#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
        return;
      }

      const callbackUrl = `${getBaseUrl(req)}/auth/google/callback`;
      const tokenBody = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        code,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code'
      }).toString();

      const tokenRes = await httpsRequestJson(
        'https://oauth2.googleapis.com/token',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(tokenBody)
          }
        },
        tokenBody
      );

      const accessToken = tokenRes.data && tokenRes.data.access_token;
      if (!accessToken) {
        redirect(res, '/?auth_error=google_token_failed#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
        return;
      }

      const userRes = await httpsRequestJson('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const gg = userRes.data || {};
      const displayName = String(gg.name || gg.given_name || gg.email || '').trim().slice(0, 60);
      if (!displayName) {
        redirect(res, '/?auth_error=google_profile_failed#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
        return;
      }

      const sessionToken = signPayload({
        name: displayName,
        provider: 'google',
        avatar: gg.picture || '',
        profileUrl: '',
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000
      });

      redirect(res, '/?auth=ok#testimoni', [
        buildCookie(STATE_COOKIE, '', req, 0),
        buildCookie(SESSION_COOKIE, sessionToken, req, 7 * 24 * 60 * 60)
      ]);
    } catch {
      redirect(res, '/?auth_error=google_failed#testimoni', [buildCookie(STATE_COOKIE, '', req, 0)]);
    }
    return;
  }

  if (pathname === '/api/status' && req.method === 'GET') {
    sendJson(res, 200, getSystemStatus());
    return;
  }

  if (pathname === '/api/ping' && req.method === 'GET') {
    const projects = readJson('projects.json', []);
    const localBase = `http://127.0.0.1:${PORT}`;
    const results = {};
    await Promise.all(
      projects.map(async (project) => {
        results[project.id] = await pingUrl(project.demoUrl, localBase);
      })
    );
    sendJson(res, 200, { checkedAt: new Date().toISOString(), results });
    return;
  }

  if (pathname === '/api/visit' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const analytics = readJson('analytics.json', { totalViews: 0, demoClicks: {} });
      if (body.type === 'demo' && typeof body.projectId === 'string' && body.projectId.length <= 64) {
        analytics.demoClicks[body.projectId] = (analytics.demoClicks[body.projectId] || 0) + 1;
      } else {
        analytics.totalViews = (analytics.totalViews || 0) + 1;
      }
      writeJson('analytics.json', analytics);
      sendJson(res, 200, analytics);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/notes' && req.method === 'POST') {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      sendJson(res, 401, {
        error: 'Login dengan Google atau GitHub diperlukan untuk mengirim testimoni.'
      });
      return;
    }

    try {
      const body = await parseBody(req);
      const message = String(body.message || '').trim().slice(0, 280);

      if (!message) {
        sendJson(res, 400, { error: 'Ulasan atau rekomendasi wajib diisi.' });
        return;
      }

      const notes = readJson('notes.json', []);
      const entry = {
        id: crypto.randomUUID(),
        author: sessionUser.name,
        provider: sessionUser.provider,
        avatar: sessionUser.avatar || '',
        profileUrl: sessionUser.profileUrl || '',
        message,
        createdAt: new Date().toISOString()
      };
      // Keep latest 50 notes so disk usage stays bounded on 25 GiB VPS.
      const updated = [entry, ...notes].slice(0, 50);
      writeJson('notes.json', updated);
      sendJson(res, 201, { note: entry, notes: updated });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(req, res, pathname);
    return;
  }

  sendJson(res, 405, { error: 'Method Not Allowed' });
});

server.listen(PORT, HOST, () => {
  console.log(`CUT & PASTE Portfolio Hub running at http://localhost:${PORT}`);
});
