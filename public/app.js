'use strict';

const state = {
  profile: null,
  projects: [],
  analytics: { totalViews: 0, demoClicks: {} },
  notes: [],
  pings: {},
  activeFilter: 'all',
  redStringOn: false,
  shuffled: false,
  deckMode: true,
  mode3d: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  lang: localStorage.getItem('cp_lang') === 'en' ? 'en' : 'id',
  lastRssMb: null,
  toastTimer: null,
  auth: { user: null, providers: { github: false, google: false } }
};

const els = {
  globalStatus: document.getElementById('global-status'),
  brandLeft: document.getElementById('brand-left'),
  brandRight: document.getElementById('brand-right'),
  brandSubtitle: document.getElementById('brand-subtitle'),
  stampTop: document.getElementById('stamp-top'),
  stampBottom: document.getElementById('stamp-bottom'),
  coverFullname: document.getElementById('cover-fullname'),
  coverRole: document.getElementById('cover-role'),
  tickerStrip: document.getElementById('ticker-strip'),
  featuredContent: document.getElementById('featured-content'),
  hubIndexList: document.getElementById('hub-index-list'),
  tocProjCount: document.getElementById('toc-proj-count'),
  tocAchCount: document.getElementById('toc-ach-count'),
  tocNoteCount: document.getElementById('toc-note-count'),
  projectsGrid: document.getElementById('projects-grid'),
  filterBar: document.getElementById('filter-bar'),
  achievementsList: document.getElementById('achievements-list'),
  notesList: document.getElementById('notes-list'),
  noteAuthGate: document.getElementById('note-auth-gate'),
  noteAuthUser: document.getElementById('note-auth-user'),
  authUserAvatar: document.getElementById('auth-user-avatar'),
  authUserName: document.getElementById('auth-user-name'),
  authUserProvider: document.getElementById('auth-user-provider'),
  btnLoginGoogle: document.getElementById('btn-login-google'),
  btnLoginGithub: document.getElementById('btn-login-github'),
  btnLogoutAuth: document.getElementById('btn-logout-auth'),
  authGateHint: document.getElementById('auth-gate-hint'),
  noteForm: document.getElementById('note-form'),
  noteFeedback: document.getElementById('note-feedback'),
  btnSubmitNote: document.getElementById('btn-submit-note'),
  statRam: document.getElementById('stat-ram'),
  statRss: document.getElementById('stat-rss'),
  statUptime: document.getElementById('stat-uptime'),
  statViews: document.getElementById('stat-views'),
  ownerAvailability: document.getElementById('owner-availability'),
  ownerRole: document.getElementById('owner-role'),
  ownerSummary: document.getElementById('owner-summary'),
  ownerDetail: document.getElementById('owner-detail'),
  ownerLocation: document.getElementById('owner-location'),
  ownerLanguages: document.getElementById('owner-languages'),
  ownerCertSummary: document.getElementById('owner-cert-summary'),
  ownerEducation: document.getElementById('owner-education'),
  ownerExperience: document.getElementById('owner-experience'),
  ownerCareer: document.getElementById('owner-career'),
  ownerValue: document.getElementById('owner-value'),
  hardSkillsList: document.getElementById('hard-skills-list'),
  softSkillsList: document.getElementById('soft-skills-list'),
  toolsList: document.getElementById('tools-list'),
  contactEmail: document.getElementById('contact-email'),
  linkMailto: document.getElementById('link-mailto'),
  linkTelegram: document.getElementById('link-telegram'),
  linkGithub: document.getElementById('link-github'),
  linkInstagram: document.getElementById('link-instagram'),
  linkTiktok: document.getElementById('link-tiktok'),
  linkDiscord: document.getElementById('link-discord'),
  linkLinkedin: document.getElementById('link-linkedin'),
  linkWebsite: document.getElementById('link-website'),
  btnCopyEmail: document.getElementById('btn-copy-email'),
  copyFeedback: document.getElementById('copy-feedback'),
  btnRedString: document.getElementById('btn-red-string'),
  btn3dMode: document.getElementById('btn-3d-mode'),
  btnShuffle: document.getElementById('btn-shuffle'),
  btnPingAll: document.getElementById('btn-ping-all'),
  pingSummaryLabel: document.getElementById('ping-summary-label'),
  btnRefreshStatus: document.getElementById('btn-refresh-status'),
  redStringLayer: document.getElementById('red-string-layer'),
  hero3dStage: document.getElementById('hero-3d-stage'),
  zine3dStack: document.getElementById('zine-3d-stack'),
  teleRotx: document.getElementById('tele-rotx'),
  teleRoty: document.getElementById('tele-roty'),
  teleDepth: document.getElementById('tele-depth'),
  readProgress: document.getElementById('read-progress'),
  zineToast: document.getElementById('zine-toast'),
  mobileDock: document.getElementById('mobile-dock'),
  btnMobileSheet: document.getElementById('btn-mobile-sheet'),
  sheetBackdrop: document.getElementById('mobile-sheet-backdrop'),
  btnCloseSheet: document.getElementById('btn-close-sheet'),
  sheetBtnRedString: document.getElementById('sheet-btn-red-string'),
  sheetBtnShuffle: document.getElementById('sheet-btn-shuffle'),
  sheetBtnPing: document.getElementById('sheet-btn-ping'),
  btnDeckPrev: document.getElementById('btn-deck-prev'),
  btnDeckNext: document.getElementById('btn-deck-next'),
  btnDeckMode: document.getElementById('btn-deck-mode'),
  deckCounter: document.getElementById('deck-counter')
};

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatUptime(totalSeconds) {
  const sec = Math.max(0, Number(totalSeconds) || 0);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (state.lang === 'en') {
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s} sec`;
  }
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m ${s}d`;
  return `${s} detik`;
}

function showBanner(message, isError = false) {
  els.globalStatus.textContent = message;
  els.globalStatus.classList.toggle('is-error', isError);
  els.globalStatus.hidden = false;
}

function hideBanner() {
  els.globalStatus.hidden = true;
}

function showToast(message) {
  if (!els.zineToast) return;
  els.zineToast.textContent = message;
  els.zineToast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.zineToast.hidden = true;
  }, 2400);
}

function updateReadProgress() {
  if (!els.readProgress) return;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const pct = maxScroll > 0 ? Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100)) : 0;
  els.readProgress.style.width = `${pct.toFixed(1)}%`;
}

function updateDeckCounter() {
  if (!els.deckCounter || !els.projectsGrid) return;
  const cards = Array.from(els.projectsGrid.querySelectorAll('.paper-scrap'));
  if (!cards.length) {
    els.deckCounter.textContent = '0 / 0';
    return;
  }
  if (!state.deckMode) {
    els.deckCounter.textContent = `${cards.length} karya`;
    return;
  }
  const containerCenter = els.projectsGrid.scrollLeft + els.projectsGrid.clientWidth / 2;
  let closestIdx = 0;
  let minDist = Infinity;
  cards.forEach((card, idx) => {
    const cardCenter = card.offsetLeft + card.offsetWidth / 2;
    const dist = Math.abs(cardCenter - containerCenter);
    if (dist < minDist) {
      minDist = dist;
      closestIdx = idx;
    }
  });
  els.deckCounter.textContent = `${closestIdx + 1} / ${cards.length}`;
}

function scrollDeckBy(direction) {
  const cards = Array.from(els.projectsGrid.querySelectorAll('.paper-scrap'));
  if (!cards.length) return;
  const cardWidth = cards[0].offsetWidth + 16;
  els.projectsGrid.scrollBy({ left: direction * cardWidth, behavior: 'smooth' });
}

function openMobileSheet() {
  if (!els.sheetBackdrop) return;
  els.sheetBackdrop.hidden = false;
  els.btnMobileSheet?.setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
}

function closeMobileSheet() {
  if (!els.sheetBackdrop) return;
  els.sheetBackdrop.hidden = true;
  els.btnMobileSheet?.setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
}

function renderProfile() {
  const p = state.profile;
  if (!p) return;

  els.brandLeft.textContent = p.brandLeft || 'CUT';
  els.brandRight.textContent = p.brandRight || 'PASTE';
  els.brandSubtitle.textContent = p.subtitle || 'LIVE DEMO & PORTFOLIO HUB';
  els.stampTop.textContent = p.stampTop || 'ISSUE 01';
  els.stampBottom.textContent = p.stampBottom || 'LIVE ON VPS';

  const owner = p.owner || {};
  els.coverFullname.textContent = owner.fullName || owner.shortName || 'sychi99';
  els.coverRole.textContent = owner.role || 'Full-Stack Developer';
  els.ownerAvailability.textContent = owner.availability || 'Tersedia';
  els.ownerRole.textContent = owner.role || '';
  els.ownerSummary.textContent = owner.summary || '';
  if (els.ownerDetail) els.ownerDetail.textContent = owner.aboutDetail || '';
  if (els.ownerLocation && owner.location) els.ownerLocation.textContent = owner.location;
  if (els.ownerLanguages && Array.isArray(p.languagesSpoken) && p.languagesSpoken.length) {
    els.ownerLanguages.textContent = p.languagesSpoken
      .map((l) => `${l.name} (${l.level})`)
      .join(' / ');
  }
  if (els.ownerCertSummary && Array.isArray(p.achievements)) {
    const issuers = Array.from(new Set(p.achievements.map((a) => a.issuer).filter(Boolean)));
    els.ownerCertSummary.textContent = `${p.achievements.length} Sertifikat (${issuers.join(' & ')})`;
  }
  els.ownerEducation.textContent = owner.education || 'Belum diisi di data/profile.json';
  els.ownerExperience.textContent = owner.experience || '';
  els.ownerCareer.textContent = owner.careerInterest || '';
  els.ownerValue.textContent = owner.valueProposition || '';

  if (Array.isArray(p.tickerItems) && p.tickerItems.length) {
    els.tickerStrip.innerHTML = p.tickerItems
      .map((item, idx) => {
        const cls = idx === 2 ? ' class="ticker-accent"' : '';
        const sep = idx < p.tickerItems.length - 1 ? '<span class="cut-mark" aria-hidden="true">/</span>' : '';
        return `<span${cls}>${escapeHtml(item)}</span>${sep}`;
      })
      .join('');
  }

  const skills = p.skills || {};
  const hard = Array.isArray(skills.hard) ? skills.hard : [];
  const soft = Array.isArray(skills.soft) ? skills.soft : [];
  const tools = Array.isArray(skills.tools) ? skills.tools : [];

  els.hardSkillsList.innerHTML = hard.length
    ? hard.map((s) => `<li class="skill-cutout" role="button" tabindex="0" data-skill="${escapeHtml(s)}">${escapeHtml(s)}</li>`).join('')
    : '<li class="empty-note">Belum ada hard skills.</li>';

  els.softSkillsList.innerHTML = soft.length
    ? soft.map((s) => `<li>${escapeHtml(s)}</li>`).join('')
    : '<li class="empty-note">Belum ada soft skills.</li>';

  els.toolsList.innerHTML = tools.length
    ? tools.map((s) => `<li class="skill-cutout" role="button" tabindex="0" data-skill="${escapeHtml(s)}">${escapeHtml(s)}</li>`).join('')
    : '<li class="empty-note">Belum ada daftar tools.</li>';

  const contact = p.contact || {};
  els.contactEmail.textContent = contact.email || '[Belum diisi]';
  els.linkMailto.href = `mailto:${(contact.email || '').replace(/^\[|\]$/g, '')}`;
  if (els.linkTelegram && contact.telegram) {
    els.linkTelegram.href = contact.telegram;
  }
  if (contact.github && els.linkGithub) els.linkGithub.href = contact.github;
  if (contact.instagram && els.linkInstagram) els.linkInstagram.href = contact.instagram;
  if (contact.tiktok && els.linkTiktok) els.linkTiktok.href = contact.tiktok;
  if (contact.discord && els.linkDiscord) els.linkDiscord.href = contact.discord;
  if (contact.linkedin && els.linkLinkedin) els.linkLinkedin.href = contact.linkedin;
  if (contact.website && els.linkWebsite) els.linkWebsite.href = contact.website;

  renderAchievements();
}

function renderAchievements() {
  const list = Array.isArray(state.profile?.achievements) ? state.profile.achievements : [];
  const isEn = state.lang === 'en';
  els.tocAchCount.textContent = isEn ? `${list.length} items` : `${list.length} item`;

  if (!list.length) {
    els.achievementsList.innerHTML = isEn
      ? '<li class="empty-note">No achievements or certificates published yet.</li>'
      : '<li class="empty-note">Belum ada pencapaian atau sertifikasi yang dipublikasikan.</li>';
    return;
  }

  const credLabel = isEn ? 'View Credential' : 'Lihat Kredensial';
  els.achievementsList.innerHTML = list
    .map((item) => {
      const linkHtml = item.credentialUrl
        ? `<a href="${escapeHtml(item.credentialUrl)}" target="_blank" rel="noopener noreferrer">${credLabel}</a>`
        : '';
      return `
        <li class="achievement-card">
          <p class="achievement-title">${escapeHtml(item.title)}</p>
          <div class="achievement-meta">
            <span>${escapeHtml(item.issuer)} (${escapeHtml(item.year || '')})</span>
            ${linkHtml}
          </div>
        </li>
      `;
    })
    .join('');
}

function renderTelemetry(status) {
  if (!status || !status.memory) return;
  state.lastRssMb = status.memory.processRssMb;
  els.statRam.textContent = `${status.memory.systemUsedGb} / ${status.memory.systemTotalGb} GB (${status.memory.systemUsedPercent}%)`;
  els.statRss.textContent = `${status.memory.processRssMb} MB`;
  els.statUptime.textContent = formatUptime(status.uptimeSeconds);
  els.statViews.textContent = String(state.analytics.totalViews || 0);
  if (typeof renderWorkbench === 'function' && wbSelected.length) {
    renderWorkbench();
  }
}

function pingBadgeHtml(projectId) {
  const ping = state.pings[projectId];
  if (!ping) return '<span class="ping-pill">Belum dicek</span>';
  if (ping.ok) {
    return `<span class="ping-pill is-up">HTTP ${ping.statusCode} (${ping.latencyMs} ms)</span>`;
  }
  return `<span class="ping-pill is-down">Offline (${escapeHtml(ping.error || ping.statusCode)})</span>`;
}

const PROJECT_ICONS = {
  laundry: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="22" height="24" rx="2.5"/><path d="M5 10h22"/><circle cx="9.5" cy="7" r="1" fill="#e04a2a" stroke="none"/><circle cx="13" cy="7" r="1" fill="#2e7fa4" stroke="none"/><circle cx="16" cy="19" r="6" stroke="#2e7fa4" stroke-width="2.5"/><path d="M12.5 19.5c1.5-1.5 2.5 1.5 4 0s2-1.5 3-0.5" stroke="#e04a2a" stroke-width="2.2"/></svg>',
  orbit: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="16" cy="16" r="5.5" fill="#2e7fa4" stroke="currentColor"/><ellipse cx="16" cy="16" rx="13" ry="5.5" transform="rotate(-28 16 16)"/><circle cx="25.5" cy="10.5" r="2.5" fill="#e04a2a" stroke="currentColor"/></svg>',
  dashboard: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="26" height="24" rx="2.5"/><path d="M3 10h26"/><path d="M9 23v-6M16 23v-9M23 23v-4" stroke="#e04a2a" stroke-width="2.8"/></svg>',
  wallet: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12V7l5 4h10l5-4v5"/><rect x="4" y="11" width="24" height="16" rx="3"/><path d="M20 17h8v5h-8a2.5 2.5 0 0 1 0-5z" fill="#e04a2a" stroke="currentColor"/><circle cx="22.5" cy="19.5" r="1" fill="#faf3e3" stroke="none"/></svg>',
  chat: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15a11 11 0 1 1 3.2 7.8L4 27l1.5-5.2A10.9 10.9 0 0 1 5 15z"/><path d="M12 13h8M12 17.5h5" stroke="#2e7fa4" stroke-width="2.6"/><path d="M23 6l1 2.2L26.2 9l-2.2.8L23 12l-1-2.2L19.8 9l2.2-.8L23 6z" fill="#e04a2a" stroke="none"/></svg>',
  heart: '<svg viewBox="0 0 32 32" width="38" height="38" fill="#e04a2a" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" aria-hidden="true"><path d="M16 27S5 20.2 5 12.4A6.4 6.4 0 0 1 16 8.2a6.4 6.4 0 0 1 11 4.2C27 20.2 16 27 16 27z"/></svg>',
  code: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7c-2.5 0-3 1.5-3 3.5V13c0 1.5-1 2.5-2.5 3 1.5.5 2.5 1.5 2.5 3v2.5c0 2 .5 3.5 3 3.5"/><path d="M20 7c2.5 0 3 1.5 3 3.5V13c0 1.5 1 2.5 2.5 3-1.5.5-2.5 1.5-2.5 3v2.5c0 2-.5 3.5-3 3.5"/><circle cx="16" cy="16" r="2.2" fill="#2e7fa4" stroke="none"/></svg>',
  budget: '<svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="20" height="24" rx="2.5"/><rect x="10" y="8" width="12" height="5" fill="#2e7fa4" stroke="currentColor"/><path d="M10 18h3M19 18h3M10 23h3M19 23h3M15 18h2M15 23h2" stroke-width="2.6"/></svg>'
};

function renderCoverHtml(proj, fallbackBadge) {
  const artClass = `art-${proj.artStyle || 'halftone-grid'}`;
  const iconSvg = PROJECT_ICONS[proj.icon] || PROJECT_ICONS.code;
  return `
    <div class="print-cover ${escapeHtml(artClass)}">
      <div class="cover-icon-badge" aria-hidden="true">${iconSvg}</div>
      <span class="cover-badge">${escapeHtml(proj.category || fallbackBadge)}</span>
      <span class="cover-num">${escapeHtml(proj.number || '00')}</span>
    </div>
  `;
}

function renderFeatured() {
  const featured = state.projects.find((p) => p.featured) || state.projects[0];
  if (!featured) {
    els.featuredContent.innerHTML = '<p class="empty-note">Belum ada proyek di data/projects.json.</p>';
    return;
  }

  const stacks = (featured.stack || [])
    .map((s) => `<span class="stack-tag">${escapeHtml(s)}</span>`)
    .join('');
  const ctaLabel = state.lang === 'en'
    ? (featured.demoUrl && !featured.demoUrl.includes('github.com') ? 'Open Live Demo' : 'Open GitHub Repo')
    : (featured.ctaLabel || 'Buka Live Demo');

  els.featuredContent.innerHTML = `
    ${renderCoverHtml(featured, state.lang === 'en' ? 'Featured Project' : 'Proyek Unggulan')}
    <h2 class="card-title">${escapeHtml(featured.title)}</h2>
    <p class="card-summary">${escapeHtml(state.lang === 'en' ? (featured.summaryEn || featured.summary) : featured.summary)}</p>
    <div class="stack-row">${stacks}</div>
    <div class="card-actions">
      <a class="tactile-btn tactile-btn-primary demo-launch-link" data-project-id="${escapeHtml(featured.id)}" href="${escapeHtml(featured.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ctaLabel)}</a>
      ${pingBadgeHtml(featured.id)}
    </div>
  `;
}

function renderIndex() {
  const isEn = state.lang === 'en';
  els.tocProjCount.textContent = isEn ? `${state.projects.length} works` : `${state.projects.length} karya`;
  if (!state.projects.length) {
    els.hubIndexList.innerHTML = `<li class="empty-note">${isEn ? 'No projects listed yet.' : 'Belum ada proyek terdaftar.'}</li>`;
    return;
  }

  els.hubIndexList.innerHTML = state.projects
    .map((proj) => {
      const clicks = state.analytics.demoClicks?.[proj.id] || 0;
      return `
        <li class="index-item">
          <a class="demo-launch-link" data-project-id="${escapeHtml(proj.id)}" href="${escapeHtml(proj.demoUrl)}" target="_blank" rel="noopener noreferrer">
            ${escapeHtml(proj.number)}. ${escapeHtml(proj.title)}
          </a>
          <span class="index-meta">${clicks} ${isEn ? 'clicks' : 'klik'}</span>
        </li>
      `;
    })
    .join('');
}

function renderFilters() {
  const categories = Array.from(new Set(state.projects.map((p) => p.category).filter(Boolean)));
  const allLabel = state.lang === 'en' ? `All (${state.projects.length})` : `Semua (${state.projects.length})`;
  const buttons = [
    `<button type="button" class="filter-chip ${state.activeFilter === 'all' ? 'is-active' : ''}" data-filter="all">${allLabel}</button>`,
    ...categories.map(
      (cat) =>
        `<button type="button" class="filter-chip ${state.activeFilter === cat ? 'is-active' : ''}" data-filter="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    )
  ];
  els.filterBar.innerHTML = buttons.join('');
}

function renderArchive() {
  const list =
    state.activeFilter === 'all'
      ? state.projects
      : state.projects.filter((p) => p.category === state.activeFilter);

  if (!list.length) {
    els.projectsGrid.innerHTML = '<p class="empty-note">Tidak ada proyek pada kategori ini.</p>';
    return;
  }

  els.projectsGrid.innerHTML = list
    .map((proj) => {
      const tapeClass = `tape-${proj.tapeColor || 'blue'}`;
      const stacks = (proj.stack || [])
        .map((s) => `<span class="stack-tag">${escapeHtml(s)}</span>`)
        .join('');
      const ctaLabel = state.lang === 'en'
        ? (proj.demoUrl && !proj.demoUrl.includes('github.com') ? 'Open Live Demo' : 'Open GitHub Repo')
        : (proj.ctaLabel || 'Buka Live Demo');
      const repoBtn =
        proj.repoUrl && proj.repoUrl !== proj.demoUrl
          ? `<a class="tactile-btn" href="${escapeHtml(proj.repoUrl)}" target="_blank" rel="noopener noreferrer">${state.lang === 'en' ? 'Source Code' : 'Kode Sumber'}</a>`
          : '';

      const caseSummary = state.lang === 'en'
        ? 'View Case Study (Background, Role, Impact)'
        : 'Lihat Studi Kasus (Latar Belakang, Peran, Dampak)';
      const lblBg = state.lang === 'en' ? 'Background &amp; Goal' : 'Latar Belakang &amp; Tujuan';
      const lblRole = state.lang === 'en' ? 'Role &amp; Process' : 'Peran &amp; Proses Kerja';
      const lblImp = state.lang === 'en' ? 'Outcome / Impact' : 'Hasil / Dampak';

      const isEn = state.lang === 'en';
      const summaryText = isEn ? (proj.summaryEn || proj.summary) : proj.summary;
      const bgText = isEn ? (proj.backgroundEn || proj.background) : proj.background;
      const roleText = isEn ? (proj.roleProcessEn || proj.roleProcess) : proj.roleProcess;
      const impactText = isEn ? (proj.impactEn || proj.impact) : proj.impact;

      const caseStudyHtml =
        bgText || roleText || impactText
          ? `
            <details class="case-details">
              <summary>${caseSummary}</summary>
              <dl class="case-dl">
                ${bgText ? `<div><dt>${lblBg}</dt><dd>${escapeHtml(bgText)}</dd></div>` : ''}
                ${roleText ? `<div><dt>${lblRole}</dt><dd>${escapeHtml(roleText)}</dd></div>` : ''}
                ${impactText ? `<div><dt>${lblImp}</dt><dd>${escapeHtml(impactText)}</dd></div>` : ''}
              </dl>
            </details>
          `
          : '';

      return `
        <article class="paper-scrap" data-string-node="proj-${escapeHtml(proj.id)}">
          <div class="washi-tape ${escapeHtml(tapeClass)}" aria-hidden="true"></div>
          ${renderCoverHtml(proj, 'Live Demo')}
          <h3 class="card-title">${escapeHtml(proj.title)}</h3>
          <p class="card-summary">${escapeHtml(summaryText)}</p>
          <div class="stack-row">${stacks}</div>
          ${caseStudyHtml}
          <div class="card-actions">
            <a class="tactile-btn tactile-btn-primary demo-launch-link" data-project-id="${escapeHtml(proj.id)}" href="${escapeHtml(proj.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ctaLabel)}</a>
            ${repoBtn}
            ${pingBadgeHtml(proj.id)}
          </div>
        </article>
      `;
    })
    .join('');

  if (state.redStringOn) {
    drawRedStrings();
  }
  updateDeckCounter();
}

function renderNotes() {
  const isEn = state.lang === 'en';
  els.tocNoteCount.textContent = isEn ? `${state.notes.length} reviews` : `${state.notes.length} ulasan`;
  if (!state.notes.length) {
    els.notesList.innerHTML = `<li class="empty-note">${isEn ? 'No testimonials or reviews yet.' : 'Belum ada testimoni atau rekomendasi.'}</li>`;
    return;
  }

  els.notesList.innerHTML = state.notes
    .slice(0, 8)
    .map((n) => {
      const dateStr = n.createdAt
        ? new Date(n.createdAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
        : '';
      const providerBadge = n.provider
        ? `<span class="provider-badge">${escapeHtml(n.provider)}</span>`
        : '';
      return `
        <li class="note-card">
          <div class="note-meta">
            <span><strong>${escapeHtml(n.author)}</strong>${providerBadge}</span>
            <span>${escapeHtml(dateStr)}</span>
          </div>
          <p class="note-text">${escapeHtml(n.message)}</p>
        </li>
      `;
    })
    .join('');
}

function renderAuthGate() {
  const user = state.auth?.user || null;
  const providers = state.auth?.providers || { github: false, google: false };

  if (user) {
    if (els.noteAuthGate) els.noteAuthGate.hidden = true;
    if (els.noteAuthUser) els.noteAuthUser.hidden = false;
    if (els.noteForm) els.noteForm.hidden = false;
    if (els.authUserName) els.authUserName.textContent = user.name;
    if (els.authUserProvider) {
      els.authUserProvider.textContent = user.provider === 'google' ? 'Google' : 'GitHub';
    }
    if (els.authUserAvatar) {
      if (user.avatar) {
        els.authUserAvatar.src = user.avatar;
        els.authUserAvatar.alt = user.name;
        els.authUserAvatar.hidden = false;
      } else {
        els.authUserAvatar.hidden = true;
      }
    }
    return;
  }

  if (els.noteAuthGate) els.noteAuthGate.hidden = false;
  if (els.noteAuthUser) els.noteAuthUser.hidden = true;
  if (els.noteForm) els.noteForm.hidden = true;

  if (els.btnLoginGoogle) {
    els.btnLoginGoogle.classList.toggle('is-disabled', !providers.google);
    els.btnLoginGoogle.setAttribute('aria-disabled', String(!providers.google));
  }
  if (els.btnLoginGithub) {
    els.btnLoginGithub.classList.toggle('is-disabled', !providers.github);
    els.btnLoginGithub.setAttribute('aria-disabled', String(!providers.github));
  }

  if (els.authGateHint) {
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (authErr) {
      els.authGateHint.textContent = 'Login gagal atau dibatalkan. Silakan coba lagi.';
      els.authGateHint.classList.add('is-error');
    } else if (!providers.google && !providers.github) {
      els.authGateHint.textContent = 'Menunggu konfigurasi OAuth Google/GitHub di server (.env).';
      els.authGateHint.classList.remove('is-error');
    } else {
      els.authGateHint.textContent = '';
      els.authGateHint.classList.remove('is-error');
    }
  }
}

function drawRedStrings() {
  const svg = els.redStringLayer;
  if (!state.redStringOn) {
    svg.innerHTML = '';
    return;
  }

  const nodes = Array.from(document.querySelectorAll('[data-string-node]'));
  if (nodes.length < 2) {
    svg.innerHTML = '';
    return;
  }

  const points = nodes.map((el) => {
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + 14
    };
  });

  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2 + 24;
    segments.push(
      `<path d="M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}" fill="none" stroke="#e04a2a" stroke-width="2.2" stroke-dasharray="6 4" opacity="0.82" />`
    );
  }
  points.forEach((pt) => {
    segments.push(
      `<circle cx="${pt.x}" cy="${pt.y}" r="5.5" fill="#e04a2a" stroke="#1b1512" stroke-width="2" />`
    );
  });

  svg.innerHTML = segments.join('');
}

async function pingAllDemos() {
  els.btnPingAll.disabled = true;
  els.pingSummaryLabel.textContent = 'MENGUJI...';
  try {
    const res = await fetch('/api/ping');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.pings = data.results || {};
    const values = Object.values(state.pings);
    const upCount = values.filter((v) => v.ok).length;
    els.pingSummaryLabel.textContent = state.lang === 'en'
      ? `${upCount}/${values.length} ONLINE`
      : `${upCount}/${values.length} AKTIF`;
    renderFeatured();
    renderArchive();
  } catch {
    els.pingSummaryLabel.textContent = 'GAGAL CEK';
    showBanner('Gagal mengecek status proyek. Pastikan server aktif.', true);
  } finally {
    els.btnPingAll.disabled = false;
  }
}

async function refreshStatus() {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const status = await res.json();
    renderTelemetry(status);
  } catch {
    showBanner('Gagal memperbarui data telemetri VPS.', true);
  }
}

async function loadHub() {
  try {
    const res = await fetch('/api/hub');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.profile = data.profile;
    state.projects = Array.isArray(data.projects) ? data.projects : [];
    state.analytics = data.analytics || { totalViews: 0, demoClicks: {} };
    state.notes = Array.isArray(data.notes) ? data.notes : [];
    state.auth = data.auth || { user: null, providers: { github: false, google: false } };

    hideBanner();
    renderProfile();
    renderTelemetry(data.status);
    renderFeatured();
    renderIndex();
    renderFilters();
    renderArchive();
    renderNotes();
    renderAuthGate();

    fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'page' })
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((updated) => {
        if (updated) {
          state.analytics = updated;
          els.statViews.textContent = String(updated.totalViews || 0);
        }
      })
      .catch(() => {});

    pingAllDemos();
  } catch {
    showBanner('Tidak dapat memuat data dari server. Pastikan node server.js sedang berjalan.', true);
  }
}

// Event Listeners
function toggleRedString() {
  state.redStringOn = !state.redStringOn;
  els.btnRedString.setAttribute('aria-pressed', String(state.redStringOn));
  document.body.classList.toggle('red-string-on', state.redStringOn);
  drawRedStrings();
  showToast(state.redStringOn ? 'Red String Mode aktif' : 'Red String Mode nonaktif');
}

function triggerShuffle() {
  state.shuffled = !state.shuffled;
  if (state.projects.length > 1) {
    state.projects = [...state.projects.slice(1), state.projects[0]];
    renderArchive();
  }
  const isCompact = window.innerWidth <= 640;
  const scraps = document.querySelectorAll('.paper-scrap');
  const angles = [-2.2, 1.8, -1.4, 2.0, -0.9, 1.3];
  scraps.forEach((card, i) => {
    if (isCompact) {
      card.style.transform = '';
      return;
    }
    const deg = state.shuffled ? angles[(i + 2) % angles.length] : angles[i % angles.length] * 0.5;
    card.style.transform = `rotate(${deg}deg)`;
  });
  if (state.redStringOn) {
    setTimeout(drawRedStrings, 180);
  }
  showToast('Urutan kartu proyek diacak');
}

els.btnRedString.addEventListener('click', toggleRedString);

window.addEventListener('scroll', () => {
  updateReadProgress();
  if (state.redStringOn) drawRedStrings();
}, { passive: true });

window.addEventListener('resize', () => {
  updateReadProgress();
  updateDeckCounter();
  if (state.redStringOn) drawRedStrings();
});

els.btnShuffle.addEventListener('click', triggerShuffle);

els.btnPingAll.addEventListener('click', () => {
  showToast('Menguji status live semua demo...');
  pingAllDemos();
});
els.btnRefreshStatus.addEventListener('click', () => {
  refreshStatus();
  showToast('Telemetri VPS disegarkan');
});

// Mobile Deck Controls
if (els.projectsGrid) {
  els.projectsGrid.addEventListener('scroll', updateDeckCounter, { passive: true });
}
els.btnDeckPrev?.addEventListener('click', () => scrollDeckBy(-1));
els.btnDeckNext?.addEventListener('click', () => scrollDeckBy(1));
els.btnDeckMode?.addEventListener('click', () => {
  state.deckMode = !state.deckMode;
  els.projectsGrid.classList.toggle('is-mobile-deck', state.deckMode);
  els.btnDeckMode.setAttribute('aria-pressed', String(state.deckMode));
  els.btnDeckMode.textContent = state.deckMode ? 'Mode Geser' : 'Mode Daftar';
  els.btnDeckPrev.disabled = !state.deckMode;
  els.btnDeckNext.disabled = !state.deckMode;
  updateDeckCounter();
  showToast(state.deckMode ? 'Proyek: Mode Geser (Swipe)' : 'Proyek: Mode Daftar Vertikal');
});

// Mobile Bottom Sheet Drawer
els.btnMobileSheet?.addEventListener('click', openMobileSheet);
els.btnCloseSheet?.addEventListener('click', closeMobileSheet);
els.sheetBackdrop?.addEventListener('click', (event) => {
  if (event.target === els.sheetBackdrop) closeMobileSheet();
});
document.querySelectorAll('.sheet-link').forEach((link) => {
  link.addEventListener('click', closeMobileSheet);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && els.sheetBackdrop && !els.sheetBackdrop.hidden) {
    closeMobileSheet();
  }
});

els.sheetBtnRedString?.addEventListener('click', () => {
  closeMobileSheet();
  toggleRedString();
});
els.sheetBtnShuffle?.addEventListener('click', () => {
  closeMobileSheet();
  triggerShuffle();
});
els.sheetBtnPing?.addEventListener('click', () => {
  closeMobileSheet();
  showToast('Menguji status live semua demo...');
  pingAllDemos();
});

// Scroll-spy for Mobile Bottom Dock
if ('IntersectionObserver' in window && els.mobileDock) {
  const dockLinks = Array.from(els.mobileDock.querySelectorAll('a[data-section]'));
  const observedIds = ['cover', 'profil', 'proyek', 'kontak'];
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        dockLinks.forEach((a) => {
          a.classList.toggle('is-active', a.dataset.section === id);
        });
      });
    },
    { rootMargin: '-35% 0px -55% 0px', threshold: 0.01 }
  );
  observedIds.forEach((id) => {
    const sec = document.getElementById(id);
    if (sec) observer.observe(sec);
  });
}

// Interactive Skill Cutouts (tap to highlight & count matching projects)
function handleSkillActivate(el) {
  el.classList.toggle('is-pinned');
  const label = el.dataset.skill || el.textContent || '';
  const keywords = label.toLowerCase().split(/[^a-z0-9.+]+/).filter((w) => w.length >= 3);
  const matched = state.projects.filter((proj) => {
    const hay = `${proj.title} ${proj.summary} ${(proj.stack || []).join(' ')}`.toLowerCase();
    return keywords.some((kw) => hay.includes(kw));
  });
  showToast(
    matched.length
      ? `${label}: dipakai di ${matched.length} proyek portofolio`
      : `${label} ditandai`
  );
}

document.addEventListener('click', (event) => {
  const skillEl = event.target.closest('.skill-cutout');
  if (skillEl) handleSkillActivate(skillEl);
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const skillEl = event.target.closest('.skill-cutout');
  if (skillEl) {
    event.preventDefault();
    handleSkillActivate(skillEl);
  }
});

els.filterBar.addEventListener('click', (event) => {
  const btn = event.target.closest('.filter-chip');
  if (!btn) return;
  state.activeFilter = btn.dataset.filter || 'all';
  renderFilters();
  renderArchive();
});

document.addEventListener('click', (event) => {
  const link = event.target.closest('.demo-launch-link');
  if (!link) return;
  const projectId = link.dataset.projectId;
  if (!projectId) return;

  fetch('/api/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'demo', projectId })
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((updated) => {
      if (updated) {
        state.analytics = updated;
        renderIndex();
      }
    })
    .catch(() => {});
});

els.btnLogoutAuth?.addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
    state.auth = { ...state.auth, user: null };
    renderAuthGate();
    showToast('Berhasil keluar dari akun');
  } catch {
    showToast('Gagal keluar dari sesi');
  }
});

els.noteForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.auth?.user) {
    els.noteFeedback.textContent = 'Login dengan Google atau GitHub terlebih dahulu.';
    els.noteFeedback.classList.add('is-error');
    return;
  }
  const message = els.noteForm.message.value.trim();

  if (!message) {
    els.noteFeedback.textContent = 'Ulasan atau rekomendasi wajib diisi.';
    els.noteFeedback.classList.add('is-error');
    return;
  }

  els.btnSubmitNote.disabled = true;
  els.noteFeedback.classList.remove('is-error');
  els.noteFeedback.textContent = 'Menyimpan rekomendasi ke server...';

  try {
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal menyimpan');

    state.notes = data.notes || state.notes;
    renderNotes();
    els.noteForm.reset();
    els.noteFeedback.textContent = 'Rekomendasi berhasil disimpan ke server.';
    showToast('Rekomendasi berhasil dikirim');
  } catch (err) {
    els.noteFeedback.textContent = err.message || 'Gagal mengirim rekomendasi.';
    els.noteFeedback.classList.add('is-error');
  } finally {
    els.btnSubmitNote.disabled = false;
  }
});

els.btnCopyEmail.addEventListener('click', async () => {
  const email = (state.profile?.contact?.email || '[nama@email.com]').replace(/^\[|\]$/g, '');
  try {
    await navigator.clipboard.writeText(email);
    els.copyFeedback.textContent = `Email disalin: ${email}`;
    els.copyFeedback.classList.remove('is-error');
    showToast(`Email disalin: ${email}`);
  } catch {
    els.copyFeedback.textContent = `Email: ${email}`;
    showToast(`Email: ${email}`);
  }
});

// Interactive 3D Stage (Cursor Hover + Touch Drag + Scroll-Tied Motion) + 3D Paper Card Tilt
const stage3d = {
  targetX: 16,
  targetY: -14,
  targetGap: 26,
  currX: 16,
  currY: -14,
  currGap: 26,
  dragging: false,
  hovering: false,
  dragStartX: 0,
  dragStartY: 0,
  baseRotX: 16,
  baseRotY: -14,
  rafId: null
};

function sync3dBodyClass() {
  document.body.classList.toggle('mode-3d-on', state.mode3d);
  document.body.classList.toggle('mode-3d-off', !state.mode3d);
  if (els.btn3dMode) {
    els.btn3dMode.setAttribute('aria-pressed', String(state.mode3d));
    const label = els.btn3dMode.querySelector('span:last-child');
    if (label) label.textContent = state.mode3d ? '3D STAGE: ON' : '3D STAGE: OFF';
  }
}

function updateScroll3dTarget() {
  if (!state.mode3d || stage3d.dragging || stage3d.hovering) return;
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  stage3d.targetX = 16 - progress * 22;
  stage3d.targetY = -14 + Math.sin(progress * Math.PI * 2) * 20;
  stage3d.targetGap = 24 + Math.min(18, progress * 28);
}

function tick3dStage(ts) {
  if (els.zine3dStack && state.mode3d) {
    if (!stage3d.dragging && !stage3d.hovering) {
      const floatX = Math.sin(ts * 0.0011) * 3.5;
      const floatY = Math.cos(ts * 0.0009) * 4.5;
      stage3d.currX += (stage3d.targetX + floatX - stage3d.currX) * 0.08;
      stage3d.currY += (stage3d.targetY + floatY - stage3d.currY) * 0.08;
    } else {
      stage3d.currX += (stage3d.targetX - stage3d.currX) * 0.14;
      stage3d.currY += (stage3d.targetY - stage3d.currY) * 0.14;
    }
    stage3d.currGap += (stage3d.targetGap - stage3d.currGap) * 0.12;

    els.zine3dStack.style.setProperty('--rx', `${stage3d.currX.toFixed(2)}deg`);
    els.zine3dStack.style.setProperty('--ry', `${stage3d.currY.toFixed(2)}deg`);
    els.zine3dStack.style.setProperty('--gap', `${stage3d.currGap.toFixed(1)}px`);

    if (els.teleRotx) els.teleRotx.textContent = `${stage3d.currX.toFixed(1)}\u00b0`;
    if (els.teleRoty) els.teleRoty.textContent = `${stage3d.currY.toFixed(1)}\u00b0`;
    if (els.teleDepth) els.teleDepth.textContent = `${Math.round(stage3d.currGap)}px`;
  }
  stage3d.rafId = requestAnimationFrame(tick3dStage);
}

if (els.hero3dStage) {
  els.hero3dStage.addEventListener('pointermove', (e) => {
    if (!state.mode3d) return;
    if (stage3d.dragging) {
      const dx = e.clientX - stage3d.dragStartX;
      const dy = e.clientY - stage3d.dragStartY;
      stage3d.targetY = Math.max(-42, Math.min(42, stage3d.baseRotY + dx * 0.35));
      stage3d.targetX = Math.max(-35, Math.min(35, stage3d.baseRotX - dy * 0.35));
      stage3d.targetGap = 42;
      return;
    }
    if (e.pointerType === 'mouse') {
      stage3d.hovering = true;
      const rect = els.hero3dStage.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      stage3d.targetY = nx * 42;
      stage3d.targetX = -ny * 34;
      stage3d.targetGap = 40;
    }
  });

  els.hero3dStage.addEventListener('pointerleave', () => {
    if (stage3d.dragging) return;
    stage3d.hovering = false;
    updateScroll3dTarget();
  });

  els.hero3dStage.addEventListener('pointerdown', (e) => {
    if (!state.mode3d) return;
    stage3d.dragging = true;
    stage3d.dragStartX = e.clientX;
    stage3d.dragStartY = e.clientY;
    stage3d.baseRotX = stage3d.currX;
    stage3d.baseRotY = stage3d.currY;
    stage3d.targetGap = 42;
    els.hero3dStage.setPointerCapture?.(e.pointerId);
  });

  const endDrag = () => {
    if (!stage3d.dragging) return;
    stage3d.dragging = false;
    stage3d.hovering = false;
    updateScroll3dTarget();
  };
  els.hero3dStage.addEventListener('pointerup', endDrag);
  els.hero3dStage.addEventListener('pointercancel', endDrag);
}

// 3D Perspective Tilt on .paper-scrap & .skill-panel cards (desktop pointer hover)
let activeTiltCard = null;
document.addEventListener('pointermove', (e) => {
  if (!state.mode3d || e.pointerType !== 'mouse' || window.innerWidth <= 768) return;
  const card = e.target.closest('.paper-scrap, .skill-panel');
  if (activeTiltCard && activeTiltCard !== card) {
    activeTiltCard.classList.remove('is-tilting');
    activeTiltCard.style.transform = '';
    activeTiltCard = null;
  }
  if (!card) return;
  const rect = card.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width - 0.5;
  const ny = (e.clientY - rect.top) / rect.height - 0.5;
  const strength = card.classList.contains('skill-panel') ? 9.5 : 6.5;
  const rx = (-ny * strength).toFixed(2);
  const ry = (nx * strength).toFixed(2);
  card.classList.add('is-tilting');
  card.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translateZ(8px)`;
  activeTiltCard = card;
});

document.addEventListener('pointerleave', () => {
  if (activeTiltCard) {
    activeTiltCard.classList.remove('is-tilting');
    activeTiltCard.style.transform = '';
    activeTiltCard = null;
  }
});

els.btn3dMode?.addEventListener('click', () => {
  state.mode3d = !state.mode3d;
  sync3dBodyClass();
  if (!state.mode3d && activeTiltCard) {
    activeTiltCard.classList.remove('is-tilting');
    activeTiltCard.style.transform = '';
    activeTiltCard = null;
  }
  showToast(state.mode3d ? 'Efek animasi 3D diaktifkan' : 'Efek animasi 3D dinonaktifkan');
});

window.addEventListener('scroll', updateScroll3dTarget, { passive: true });
sync3dBodyClass();
updateScroll3dTarget();
stage3d.rafId = requestAnimationFrame(tick3dStage);

// Scroll-driven 3D paper reveal ("one scroll at a time")
if ('IntersectionObserver' in window) {
  const revealTargets = document.querySelectorAll('.section-block .paper-scrap, .skill-panel, .dual-section .paper-scrap, .colophon-section .paper-scrap');
  const revealObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          revealObs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
  );
  revealTargets.forEach((el) => {
    el.classList.add('reveal-3d');
    revealObs.observe(el);
  });
}

// Interactive 3D Drag-and-Drop Stack Workbench
const wbPalette = document.getElementById('wb-palette');
const wbDropzone = document.getElementById('wb-dropzone');
const wbBoard3d = document.getElementById('wb-board-3d');
const wbPlacedLayer = document.getElementById('wb-placed-layer');
const wbBoardHint = document.getElementById('wb-board-hint');
const wbCount = document.getElementById('wb-count');
const wbReceiptItems = document.getElementById('wb-receipt-items');
const wbMatchList = document.getElementById('wb-match-list');
const btnWbReset = document.getElementById('btn-wb-reset');

const wbSelected = [];

const WB_NOTES = {
  Rust: 'Axum + Tokio (Ringan & Cepat)',
  'Node.js': 'Zero-deps REST & SSR',
  React: 'SPA & UI Interaktif',
  TypeScript: 'Type-safe Backend/Frontend',
  JavaScript: 'ES2024 Vanilla & DOM',
  SQLite: 'Database Lokal Cepat',
  Bot: 'Discord.js v14 & Baileys WA',
  Python: 'Python & Machine Learning'
};

const WB_NOTES_EN = {
  Rust: 'Axum + Tokio (Fast & Lightweight)',
  'Node.js': 'Zero-deps REST & SSR',
  React: 'SPA & Interactive UI',
  TypeScript: 'Type-safe Backend/Frontend',
  JavaScript: 'ES2024 Vanilla & DOM',
  SQLite: 'Fast Local Database',
  Bot: 'Discord.js v14 & Baileys WA',
  Python: 'Python & Machine Learning'
};

function getWbNote(tok) {
  if (tok === 'Rust' && state.lastRssMb != null) {
    return `Axum + Tokio (${state.lastRssMb} MB RAM)`;
  }
  const map = state.lang === 'en' ? WB_NOTES_EN : WB_NOTES;
  return map[tok] || 'Stack';
}

function renderWorkbench() {
  if (!wbPlacedLayer || !wbReceiptItems || !wbMatchList) return;
  const isEn = state.lang === 'en';
  if (wbCount) wbCount.textContent = isEn ? `${wbSelected.length} selected` : `${wbSelected.length} dipilih`;
  if (wbBoardHint) wbBoardHint.hidden = wbSelected.length > 0;

  document.querySelectorAll('.wb-token').forEach((btn) => {
    btn.classList.toggle('is-placed', wbSelected.includes(btn.dataset.token));
  });

  const rots = [-3, 2, -2, 3, -1.5, 2.5, -2.5, 1.5];
  wbPlacedLayer.innerHTML = wbSelected
    .map((tok, i) => `<button type="button" class="wb-chip-3d" data-remove-token="${escapeHtml(tok)}" style="--chip-rot:${rots[i % rots.length]}deg" title="${isEn ? 'Click to remove' : 'Klik untuk lepas'}">${escapeHtml(tok)} &times;</button>`)
    .join('');

  if (!wbSelected.length) {
    wbReceiptItems.innerHTML = `<li class="empty-note">${isEn ? 'No technologies placed on the 3D board yet.' : 'Belum ada teknologi di papan 3D.'}</li>`;
    wbMatchList.innerHTML = `<li class="empty-note">${isEn ? 'Pick at least 1 technology to match case studies.' : 'Pilih minimal 1 teknologi untuk mencocokkan studi kasus.'}</li>`;
    return;
  }

  wbReceiptItems.innerHTML = wbSelected
    .map((tok) => `<li><strong>${escapeHtml(tok)}</strong><span>${escapeHtml(getWbNote(tok))}</span></li>`)
    .join('');

  const matched = state.projects.filter((proj) => {
    const hay = `${proj.title} ${proj.summary} ${(proj.stack || []).join(' ')} ${proj.background || ''}`.toLowerCase();
    return wbSelected.some((tok) => {
      const k = tok.toLowerCase();
      if (k === 'bot') return hay.includes('bot') || hay.includes('discord') || hay.includes('whatsapp');
      if (k === 'rust') return hay.includes('vps') || hay.includes('zero') || hay.includes('node.js');
      return hay.includes(k);
    });
  });

  wbMatchList.innerHTML = matched.length
    ? matched
        .slice(0, 4)
        .map((p) => `<li><a href="${escapeHtml(p.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.title)} &rarr;</a></li>`)
        .join('')
    : `<li><span>${isEn ? 'Ready to build custom with your chosen stack!' : 'Siap dibangun custom sesuai stack pilihanmu!'}</span></li>`;
}

function toggleWbToken(token) {
  if (!token) return;
  const idx = wbSelected.indexOf(token);
  if (idx >= 0) {
    wbSelected.splice(idx, 1);
  } else {
    wbSelected.push(token);
  }
  renderWorkbench();
}

function addWbToken(token) {
  if (!token) return;
  if (!wbSelected.includes(token)) {
    wbSelected.push(token);
    renderWorkbench();
    showToast(`${token} dipasang ke papan 3D`);
  }
}

wbPalette?.addEventListener('click', (e) => {
  const btn = e.target.closest('.wb-token');
  if (!btn) return;
  toggleWbToken(btn.dataset.token);
});

wbPalette?.addEventListener('dragstart', (e) => {
  const btn = e.target.closest('.wb-token');
  if (!btn || !e.dataTransfer) return;
  e.dataTransfer.setData('text/plain', btn.dataset.token || '');
  e.dataTransfer.effectAllowed = 'copy';
});

wbDropzone?.addEventListener('dragover', (e) => {
  e.preventDefault();
  wbDropzone.classList.add('is-dragover');
});

wbDropzone?.addEventListener('dragleave', () => {
  wbDropzone.classList.remove('is-dragover');
});

wbDropzone?.addEventListener('drop', (e) => {
  e.preventDefault();
  wbDropzone.classList.remove('is-dragover');
  const token = e.dataTransfer?.getData('text/plain');
  addWbToken(token);
});

wbDropzone?.addEventListener('pointermove', (e) => {
  if (!state.mode3d || !wbBoard3d || e.pointerType !== 'mouse') return;
  const rect = wbDropzone.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width - 0.5;
  const ny = (e.clientY - rect.top) / rect.height - 0.5;
  wbBoard3d.style.transform = `rotateX(${(12 - ny * 14).toFixed(1)}deg) rotateY(${(nx * 16).toFixed(1)}deg)`;
});

wbDropzone?.addEventListener('pointerleave', () => {
  if (wbBoard3d) wbBoard3d.style.transform = '';
});

wbPlacedLayer?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-remove-token]');
  if (!chip) return;
  toggleWbToken(chip.dataset.removeToken);
});

btnWbReset?.addEventListener('click', () => {
  wbSelected.length = 0;
  renderWorkbench();
  showToast('Papan 3D dikosongkan');
});

// Command Palette (Ctrl+K)
const cmdBackdrop = document.getElementById('cmd-backdrop');
const cmdInput = document.getElementById('cmd-input');
const cmdList = document.getElementById('cmd-list');
const btnOpenCmd = document.getElementById('btn-open-cmd');
const btnCloseCmd = document.getElementById('btn-close-cmd');
const sheetBtnCmd = document.getElementById('sheet-btn-cmd');

let cmdFiltered = [];
let cmdActiveIdx = 0;

function getCommands() {
  const base = [
    { label: 'Buka Resume / CV (Print PDF)', tag: 'Halaman', run: () => { window.location.href = '/resume'; } },
    { label: 'Lompat ke Profil Diri', tag: 'Bagian', run: () => { document.getElementById('profil')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Lompat ke Keahlian & 3D Workbench', tag: 'Bagian', run: () => { document.getElementById('keahlian')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Lompat ke Studi Kasus Proyek', tag: 'Bagian', run: () => { document.getElementById('proyek')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Lompat ke Aktivitas GitHub Live', tag: 'Bagian', run: () => { document.getElementById('github-pulse')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Lompat ke Pencapaian & Sertifikasi (8)', tag: 'Bagian', run: () => { document.getElementById('sertifikasi')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Lompat ke Testimoni & Rekomendasi', tag: 'Bagian', run: () => { document.getElementById('testimoni')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Lompat ke Informasi Kontak', tag: 'Bagian', run: () => { document.getElementById('kontak')?.scrollIntoView({ behavior: 'smooth' }); } },
    { label: 'Toggle 3D Stage & Tilt', tag: 'Aksi', run: () => { els.btn3dMode?.click(); } },
    { label: 'Toggle Red String Mode', tag: 'Aksi', run: () => { toggleRedString(); } },
    { label: 'Acak Tata Letak Kartu (Shuffle)', tag: 'Aksi', run: () => { triggerShuffle(); } },
    { label: 'Ping Semua Live Demo', tag: 'Aksi', run: () => { pingAllDemos(); showToast('Menguji status semua demo...'); } },
    { label: 'Salin Email Profesional', tag: 'Kontak', run: () => { els.btnCopyEmail?.click(); } },
    { label: 'Buka Telegram (@Archiellazt)', tag: 'Kontak', run: () => { window.open(state.profile?.contact?.telegram || 'https://t.me/Archiellazt', '_blank', 'noopener'); } },
    { label: 'Buka GitHub (@sychi99)', tag: 'Kontak', run: () => { window.open(state.profile?.contact?.github || 'https://github.com/sychi99', '_blank', 'noopener'); } }
  ];

  const projCmds = (state.projects || []).map((p) => ({
    label: `Proyek: ${p.title}`,
    tag: p.category || 'Proyek',
    run: () => { window.open(p.demoUrl, '_blank', 'noopener'); }
  }));

  return [...base, ...projCmds];
}

function renderCmdList() {
  if (!cmdList) return;
  const q = (cmdInput?.value || '').trim().toLowerCase();
  const all = getCommands();
  cmdFiltered = q ? all.filter((c) => `${c.label} ${c.tag}`.toLowerCase().includes(q)) : all;
  if (cmdActiveIdx >= cmdFiltered.length) cmdActiveIdx = 0;

  if (!cmdFiltered.length) {
    cmdList.innerHTML = '<li class="empty-note" style="padding:0.75rem;">Tidak ada perintah yang cocok.</li>';
    return;
  }

  cmdList.innerHTML = cmdFiltered
    .map(
      (c, idx) => `
        <li>
          <button type="button" class="cmd-item ${idx === cmdActiveIdx ? 'is-selected' : ''}" data-cmd-idx="${idx}" role="option" aria-selected="${idx === cmdActiveIdx}">
            <span>${escapeHtml(c.label)}</span>
            <span class="cmd-item-tag">${escapeHtml(c.tag)}</span>
          </button>
        </li>
      `
    )
    .join('');
}

function openCmdPalette() {
  if (!cmdBackdrop) return;
  cmdBackdrop.hidden = false;
  if (cmdInput) {
    cmdInput.value = '';
    cmdActiveIdx = 0;
    renderCmdList();
    setTimeout(() => cmdInput.focus(), 20);
  }
}

function closeCmdPalette() {
  if (!cmdBackdrop) return;
  cmdBackdrop.hidden = true;
}

btnOpenCmd?.addEventListener('click', openCmdPalette);
btnCloseCmd?.addEventListener('click', closeCmdPalette);
sheetBtnCmd?.addEventListener('click', () => {
  closeMobileSheet();
  openCmdPalette();
});
cmdBackdrop?.addEventListener('click', (e) => {
  if (e.target === cmdBackdrop) closeCmdPalette();
});
cmdInput?.addEventListener('input', () => {
  cmdActiveIdx = 0;
  renderCmdList();
});
cmdList?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-cmd-idx]');
  if (!btn) return;
  const item = cmdFiltered[Number(btn.dataset.cmdIdx)];
  closeCmdPalette();
  item?.run();
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (cmdBackdrop && !cmdBackdrop.hidden) closeCmdPalette();
    else openCmdPalette();
    return;
  }
  if (!cmdBackdrop || cmdBackdrop.hidden) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeCmdPalette();
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (cmdFiltered.length) {
      cmdActiveIdx = (cmdActiveIdx + 1) % cmdFiltered.length;
      renderCmdList();
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (cmdFiltered.length) {
      cmdActiveIdx = (cmdActiveIdx - 1 + cmdFiltered.length) % cmdFiltered.length;
      renderCmdList();
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const item = cmdFiltered[cmdActiveIdx];
    closeCmdPalette();
    item?.run();
  }
});

// Live GitHub Activity Pulse (@sychi99, cached 15 min in sessionStorage)
let lastGithubPulseData = null;

function formatRelativeTime(iso) {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (state.lang === 'en') {
    if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  }
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))} mnt lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`;
  return `${Math.floor(diffSec / 86400)} hari lalu`;
}

function renderGithubPulse(data) {
  lastGithubPulseData = data;
  const isEn = state.lang === 'en';
  const repoCountEl = document.getElementById('gh-repo-count');
  const langBarEl = document.getElementById('gh-lang-bar');
  const langLegendEl = document.getElementById('gh-lang-legend');
  const eventsEl = document.getElementById('gh-events-list');
  if (!langBarEl || !langLegendEl || !eventsEl) return;

  const palette = ['#e04a2a', '#2e7fa4', '#1b1512', '#8c6d46', '#6b8e6b'];
  if (repoCountEl) {
    repoCountEl.textContent = isEn ? `${data.repoCount || 0} public repos` : `${data.repoCount || 0} repo publik`;
  }

  const langs = Array.isArray(data.languages) ? data.languages : [];
  if (langs.length) {
    langBarEl.innerHTML = langs
      .map((l, i) => `<span class="gh-lang-seg" style="width:${l.pct}%;background:${palette[i % palette.length]}" title="${escapeHtml(l.name)} ${l.pct}%"></span>`)
      .join('');
    langLegendEl.innerHTML = langs
      .map((l, i) => `<li><span class="gh-swatch" style="background:${palette[i % palette.length]}"></span><strong>${escapeHtml(l.name)}</strong> ${l.pct}%</li>`)
      .join('');
  } else {
    langLegendEl.innerHTML = `<li class="empty-note">${isEn ? 'Language stats unavailable.' : 'Data bahasa belum tersedia.'}</li>`;
  }

  const events = Array.isArray(data.events) ? data.events : [];
  eventsEl.innerHTML = events.length
    ? events
        .map((ev) => {
          const summary = isEn && ev.summary === 'Push pembaruan kode' ? 'Pushed code update' : ev.summary;
          return `
            <li class="gh-event-item">
              <div class="gh-event-meta">
                <a href="${escapeHtml(ev.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ev.repo)}</a>
                <span>${escapeHtml(formatRelativeTime(ev.createdAt))}</span>
              </div>
              <p class="gh-event-msg">${escapeHtml(summary)}</p>
            </li>
          `;
        })
        .join('')
    : `<li class="empty-note">${isEn ? 'No recent public activity.' : 'Belum ada aktivitas publik terbaru.'}</li>`;
}

async function loadGithubPulse() {
  const cacheKey = 'cp_gh_pulse_v1';
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
    if (cached && Date.now() - cached.savedAt < 15 * 60 * 1000) {
      renderGithubPulse(cached.data);
      return;
    }
  } catch {}

  try {
    const [reposRes, eventsRes] = await Promise.all([
      fetch('https://api.github.com/users/sychi99/repos?sort=updated&per_page=15'),
      fetch('https://api.github.com/users/sychi99/events/public?per_page=10')
    ]);
    if (!reposRes.ok) throw new Error('GitHub API limit');
    const repos = await reposRes.json();
    const rawEvents = eventsRes.ok ? await eventsRes.json() : [];

    const ownRepos = (Array.isArray(repos) ? repos : []).filter((r) => !r.fork);
    const counts = {};
    ownRepos.forEach((r) => {
      if (r.language) counts[r.language] = (counts[r.language] || 0) + 1;
    });
    const totalLang = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
    const languages = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, c]) => ({ name, pct: Math.round((c / totalLang) * 100) }));

    const events = [];
    for (const ev of Array.isArray(rawEvents) ? rawEvents : []) {
      if (events.length >= 3) break;
      const repoName = ev.repo?.name || 'sychi99';
      const repoUrl = `https://github.com/${repoName}`;
      if (ev.type === 'PushEvent') {
        const msg = ev.payload?.commits?.[0]?.message?.split('\n')[0] || 'Push pembaruan kode';
        events.push({ repo: repoName.replace(/^sychi99\//, ''), url: repoUrl, summary: msg, createdAt: ev.created_at });
      } else if (ev.type === 'CreateEvent') {
        events.push({ repo: repoName.replace(/^sychi99\//, ''), url: repoUrl, summary: `Membuat ${ev.payload?.ref_type || 'branch/repo'} baru`, createdAt: ev.created_at });
      } else if (ev.type === 'PullRequestEvent') {
        events.push({ repo: repoName.replace(/^sychi99\//, ''), url: repoUrl, summary: `PR: ${ev.payload?.pull_request?.title || 'Kontribusi'}`, createdAt: ev.created_at });
      }
    }

    const pulseData = { repoCount: ownRepos.length, languages, events };
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), data: pulseData }));
    } catch {}
    renderGithubPulse(pulseData);
  } catch {
    const eventsEl = document.getElementById('gh-events-list');
    if (eventsEl) eventsEl.innerHTML = '<li class="empty-note">GitHub API sedang limit. Coba muat ulang beberapa saat lagi.</li>';
  }
}

// Screenshot Lightbox Modal
const lightboxBackdrop = document.getElementById('lightbox-backdrop');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');
const btnCloseLightbox = document.getElementById('btn-close-lightbox');

function openLightbox(src, title) {
  if (!lightboxBackdrop || !lightboxImg) return;
  lightboxImg.src = src;
  lightboxImg.alt = title || 'Preview proyek';
  if (lightboxCaption) lightboxCaption.textContent = title || 'PREVIEW PROYEK';
  lightboxBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  if (!lightboxBackdrop) return;
  lightboxBackdrop.hidden = true;
  document.body.style.overflow = '';
}

document.addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-preview-src]');
  if (trigger) openLightbox(trigger.dataset.previewSrc, trigger.dataset.previewTitle);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && lightboxBackdrop && !lightboxBackdrop.hidden) {
    closeLightbox();
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    const trigger = e.target.closest('[data-preview-src]');
    if (trigger) {
      e.preventDefault();
      openLightbox(trigger.dataset.previewSrc, trigger.dataset.previewTitle);
    }
  }
});

btnCloseLightbox?.addEventListener('click', closeLightbox);
lightboxBackdrop?.addEventListener('click', (e) => {
  if (e.target === lightboxBackdrop) closeLightbox();
});

// ID / EN Language Toggle
const btnLangToggle = document.getElementById('btn-lang-toggle');
const sheetBtnLang = document.getElementById('sheet-btn-lang');

const EN_OWNER_COPY = {
  availability: 'Open for Engineering Opportunities & Collaboration',
  summary: 'I am Abdul Muhaiminul Qudus, an Informatics undergraduate at Universitas Siliwangi focusing on full-stack web applications, automation services, and self-hosted infrastructure.',
  aboutDetail: 'In every project, I prioritize lightweight and maintainable architecture. My work spans zero-dependency analytics dashboards, Discord and WhatsApp bot integrations, and migrating this portfolio backend to Rust Axum so it stays fast and lightweight. I handle development end to end, from implementation to deployment, OAuth authentication, and mobile optimization.',
  education: 'B.Sc. in Informatics, Universitas Siliwangi.',
  experience: 'Independently built open-source projects on GitHub (@sychi99), including Dashboard-Dasis (student analytics), MeoWallet (Discord + web finance tracker), WhatsApp-Service (Baileys REST API), and this Rust Axum Portfolio Hub.',
  careerInterest: 'Open to internships and Full-Stack Web Developer or Backend Engineer roles (Node.js, TypeScript, and Rust) focused on performance and reliability.',
  valueProposition: 'Delivering production-ready applications with efficient resource usage and verifiable live demos.'
};

function applyLanguage(lang) {
  state.lang = lang === 'en' ? 'en' : 'id';
  localStorage.setItem('cp_lang', state.lang);
  document.documentElement.lang = state.lang;
  const isEn = state.lang === 'en';

  if (btnLangToggle) btnLangToggle.textContent = isEn ? 'EN / ID' : 'ID / EN';
  if (sheetBtnLang) sheetBtnLang.textContent = isEn ? 'Language: EN' : 'Bahasa: ID';

  const navTexts = isEn
    ? ['Contents', 'About', 'Skills', 'Case Studies', 'Certificates', 'Testimonials', 'Contact']
    : ['Daftar Isi', 'Profil', 'Keahlian', 'Studi Kasus', 'Sertifikasi', 'Testimoni', 'Kontak'];
  document.querySelectorAll('.zine-nav .nav-link').forEach((a, i) => {
    if (navTexts[i]) a.textContent = navTexts[i];
  });

  const searchSpan = document.querySelector('#btn-open-cmd [data-i18n="nav_search"]');
  if (searchSpan) searchSpan.textContent = isEn ? 'Search' : 'Cari';

  const dockTexts = isEn
    ? ['Cover', 'About', 'Projects', 'Contact', 'Menu']
    : ['Sampul', 'Profil', 'Proyek', 'Kontak', 'Menu'];
  document.querySelectorAll('#mobile-dock .dock-item span').forEach((sp, i) => {
    if (dockTexts[i]) sp.textContent = dockTexts[i];
  });

  const headingMap = [
    ['profil-heading', isEn ? 'ABOUT <span class="hl-red">ME</span>' : 'PROFIL <span class="hl-red">DIRI</span>'],
    ['keahlian-heading', isEn ? 'SKILLS &amp; <span class="hl-blue">TOOLS</span>' : 'KEAHLIAN &amp; <span class="hl-blue">TOOLS</span>'],
    ['proyek-heading', isEn ? 'PROJECT <span class="hl-red">CASE STUDIES</span>' : 'STUDI KASUS <span class="hl-red">PROYEK</span>'],
    ['kontak-heading', isEn ? 'CONTACT <span class="hl-red">INFO</span>' : 'INFORMASI <span class="hl-red">KONTAK</span>']
  ];
  headingMap.forEach(([id, html]) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  });

  const certH = document.querySelector('#sertifikasi .scrap-heading');
  if (certH) certH.innerHTML = isEn ? 'ACHIEVEMENTS &amp; <span class="hl-blue">CERTIFICATES</span>' : 'PENCAPAIAN &amp; <span class="hl-blue">SERTIFIKASI</span>';
  const testH = document.querySelector('#testimoni .scrap-heading');
  if (testH) testH.innerHTML = isEn ? 'TESTIMONIALS &amp; <span class="hl-red">REVIEWS</span>' : 'TESTIMONI &amp; <span class="hl-red">REKOMENDASI</span>';
  const wbH = document.querySelector('#stack-workbench .scrap-heading');
  if (wbH) wbH.innerHTML = isEn ? 'BUILD YOUR <span class="hl-red">STACK</span>' : 'RAKIT <span class="hl-red">STACK</span> PROYEKMU';
  const ghH = document.querySelector('#github-pulse .scrap-heading');
  if (ghH) ghH.innerHTML = isEn ? 'LATEST <span class="hl-blue">GITHUB</span> ACTIVITY' : 'AKTIVITAS <span class="hl-blue">GITHUB</span> TERBARU';

  if (state.profile?.owner) {
    const o = state.profile.owner;
    if (els.ownerAvailability) els.ownerAvailability.textContent = isEn ? EN_OWNER_COPY.availability : (o.availability || '');
    if (els.ownerSummary) els.ownerSummary.textContent = isEn ? EN_OWNER_COPY.summary : (o.summary || '');
    if (els.ownerDetail) els.ownerDetail.textContent = isEn ? EN_OWNER_COPY.aboutDetail : (o.aboutDetail || '');
    if (els.ownerEducation) els.ownerEducation.textContent = isEn ? EN_OWNER_COPY.education : (o.education || '');
    if (els.ownerExperience) els.ownerExperience.textContent = isEn ? EN_OWNER_COPY.experience : (o.experience || '');
    if (els.ownerCareer) els.ownerCareer.textContent = isEn ? EN_OWNER_COPY.careerInterest : (o.careerInterest || '');
    if (els.ownerValue) els.ownerValue.textContent = isEn ? EN_OWNER_COPY.valueProposition : (o.valueProposition || '');
  }

  const factLabels = isEn
    ? ['EDUCATION', 'EXPERIENCE & PROJECTS', 'CAREER INTEREST', 'VALUE PROPOSITION']
    : ['LATAR BELAKANG PENDIDIKAN', 'PENGALAMAN KERJA & PROYEK', 'MINAT KARIER', 'NILAI JUAL UTAMA'];
  document.querySelectorAll('.about-facts .fact-item dt').forEach((dt, i) => {
    if (factLabels[i]) dt.textContent = factLabels[i];
  });

  const footerP = document.querySelector('.zine-footer p');
  if (footerP) {
    footerP.innerHTML = isEn
      ? '&copy; 2026 Abdul Muhaiminul Qudus. All rights reserved.'
      : '&copy; 2026 Abdul Muhaiminul Qudus. Hak cipta dilindungi.';
  }

  // Complete UI translation for every remaining label & section
  const setText = (sel, idVal, enVal) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = isEn ? enVal : idVal;
  };
  const setHtml = (sel, idVal, enVal) => {
    const el = document.querySelector(sel);
    if (el) el.innerHTML = isEn ? enVal : idVal;
  };

  setText('.tele-hint', 'Gerakkan kursor / geser kartu', 'Move cursor / drag card');
  setHtml('.scrap-index .scrap-heading', 'DAFTAR <span class="hl-red">ISI</span>', 'TABLE OF <span class="hl-red">CONTENTS</span>');
  setHtml('.scrap-guestbook .scrap-heading', 'INDEKS <span class="hl-blue">KARYA</span>', 'PROJECT <span class="hl-blue">INDEX</span>');
  setText('.scrap-guestbook .scrap-intro', 'Tautan langsung ke repository GitHub terbaru dan demo aktif yang sedang berjalan di server ini.', 'Direct links to my latest GitHub repositories and live demos running on this server.');
  setText('.scrap-guestbook .card-actions a', 'Baca Semua Studi Kasus', 'Read All Case Studies');
  setText('#btn-refresh-status', 'Segarkan', 'Refresh');

  const teleDts = document.querySelectorAll('#telemetry-grid dt');
  const teleLabels = isEn
    ? ['System RAM', 'Rust Process RAM', 'Uptime', 'Total Visits']
    : ['RAM Sistem', 'RAM Proses Rust', 'Uptime', 'Total Kunjungan'];
  teleDts.forEach((dt, i) => { if (teleLabels[i]) dt.textContent = teleLabels[i]; });

  const tocTitles = isEn
    ? ['01. About Me', '02. Skills & Tools', '03. Project Case Studies', '04. Achievements & Certificates', '05. Testimonials & Reviews', '06. Contact Info']
    : ['01. Profil Diri (About Me)', '02. Keahlian & Tools', '03. Studi Kasus Proyek', '04. Pencapaian & Sertifikasi', '05. Testimoni & Rekomendasi', '06. Informasi Kontak'];
  const tocMetas = isEn
    ? ['Background', 'Hard & Soft', null, null, null, 'Reach Out']
    : ['Latar & Nilai', 'Hard & Soft', null, null, null, 'Hubungi'];
  document.querySelectorAll('.toc-list li a').forEach((a, i) => {
    const spans = a.querySelectorAll('span');
    if (spans[0] && tocTitles[i]) spans[0].textContent = tocTitles[i];
    if (spans[1] && tocMetas[i]) spans[1].textContent = tocMetas[i];
  });

  // Ticker strip
  if (state.profile?.tickerItems) {
    const tickerList = isEn
      ? ['GITHUB', 'SELF-HOSTED', 'RUST NATIVE ENGINE', 'CASE STUDIES & LIVE DEMOS', '24/7 ONLINE']
      : state.profile.tickerItems;
    els.tickerStrip.innerHTML = tickerList
      .map((item, idx) => {
        const cls = idx === 2 ? ' class="ticker-accent"' : '';
        const sep = idx < tickerList.length - 1 ? '<span class="cut-mark" aria-hidden="true">/</span>' : '';
        return `<span${cls}>${escapeHtml(item)}</span>${sep}`;
      })
      .join('');
  }

  // Ping summary button
  const pingValues = Object.values(state.pings || {});
  if (pingValues.length) {
    const upCount = pingValues.filter((v) => v.ok).length;
    els.pingSummaryLabel.textContent = isEn ? `${upCount}/${pingValues.length} ONLINE` : `${upCount}/${pingValues.length} AKTIF`;
  }

  // About meta labels & actions
  const aboutMetaLabels = isEn ? ['LOCATION', 'LANGUAGES', 'CERTIFICATES'] : ['DOMISILI', 'BAHASA', 'SERTIFIKASI'];
  document.querySelectorAll('.about-meta-list .mono-label').forEach((el, i) => {
    if (aboutMetaLabels[i]) el.textContent = aboutMetaLabels[i];
  });
  if (els.ownerCertSummary && Array.isArray(state.profile?.achievements)) {
    const issuers = Array.from(new Set(state.profile.achievements.map((a) => a.issuer).filter(Boolean)));
    els.ownerCertSummary.textContent = isEn
      ? `${state.profile.achievements.length} Certificates (${issuers.join(' & ')})`
      : `${state.profile.achievements.length} Sertifikat (${issuers.join(' & ')})`;
  }
  const aboutActions = document.querySelectorAll('.owner-actions a');
  if (aboutActions[0]) aboutActions[0].textContent = isEn ? 'Open Resume / CV' : 'Buka Resume / CV';
  if (aboutActions[1]) aboutActions[1].innerHTML = isEn ? 'Chat on Telegram &#8599;' : 'Diskusi di Telegram &#8599;';

  // Skills section
  setText('#keahlian .section-sub', 'Keterampilan teknis (hard skills), nonteknis (soft skills), serta perangkat lunak yang dipakai sehari-hari.', 'Technical skills (hard skills), soft skills, and daily engineering tools.');
  setText('.skill-panel-hard .mono-label', 'HARD SKILLS (TEKNIS)', 'HARD SKILLS (TECHNICAL)');
  setText('.skill-panel-soft .mono-label', 'SOFT SKILLS (NONTEKNIS)', 'SOFT SKILLS');
  setText('.skill-panel-tools .mono-label', 'TOOLS & PERANGKAT LUNAK', 'TOOLS & SOFTWARE');

  if (state.profile?.skills) {
    const enSoft = [
      'Algorithmic & Analytical Problem Solving',
      'End-to-End Technical Problem Solving',
      'Technical Documentation, Specs & PRD Writing',
      'AI-Assisted Workflows & Prompt Engineering',
      'Independent Project Management & Iteration',
      'Clear & Concise Technical Communication'
    ];
    const enHard = (state.profile.skills.hard || []).map((s) =>
      s
        .replace('Pemodelan Data', 'Data Modeling')
        .replace('Klasifikasi, Regresi, Clustering', 'Classification, Regression, Clustering')
    );
    const hardList = isEn ? enHard : (state.profile.skills.hard || []);
    const softList = isEn ? enSoft : (state.profile.skills.soft || []);
    els.hardSkillsList.innerHTML = hardList
      .map((s) => `<li class="skill-cutout" role="button" tabindex="0" data-skill="${escapeHtml(s)}">${escapeHtml(s)}</li>`)
      .join('');
    els.softSkillsList.innerHTML = softList.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  }

  // 3D Stack Workbench
  setText('#stack-workbench .scrap-intro', 'Seret (drag) atau ketuk keping teknologi ke papan 3D di tengah untuk melihat kecocokan proyek & arsitektur yang pernah saya bangun.', 'Drag or tap technology chips onto the 3D board to see matching projects and architecture from my portfolio.');
  setText('#btn-wb-reset', 'Reset Papan', 'Reset Board');
  setText('#wb-board-hint', 'TARIK ATAU KETUK KEPING KE SINI', 'DRAG OR TAP CHIPS HERE');
  setText('.wb-receipt-head .mono-label', 'RINGKASAN STACK', 'STACK SUMMARY');
  setText('#wb-match-box .mono-label', 'PROYEK RELEVAN', 'MATCHING PROJECTS');
  const wbBtns = document.querySelectorAll('.wb-receipt-foot a');
  if (wbBtns[0]) wbBtns[0].textContent = isEn ? 'View Case Studies' : 'Lihat Studi Kasus';
  if (wbBtns[1]) wbBtns[1].textContent = isEn ? 'Chat on Telegram' : 'Diskusi di Telegram';
  renderWorkbench();

  // Projects & GitHub Pulse
  setText('#proyek .section-sub', 'Bukti nyata karya di GitHub (@sychi99) dan live demo aktif, lengkap dengan latar belakang, peran, proses kerja, dan dampaknya.', 'Real work from GitHub (@sychi99) and active live demos, complete with background, role, process, and measurable impact.');
  setText('#github-pulse .gh-pulse-head a', 'Buka Profil GitHub ↗', 'Open GitHub Profile ↗');
  setText('.gh-stat-row .mono-label', 'BAHASA TERATAS', 'TOP LANGUAGES');
  setText('.gh-events-panel .mono-label', 'COMMIT & AKTIVITAS TERAKHIR', 'RECENT COMMITS & ACTIVITY');
  if (lastGithubPulseData) renderGithubPulse(lastGithubPulseData);

  // Achievements & Testimonials
  setText('#sertifikasi .scrap-intro', 'Daftar penghargaan, lomba, lisensi profesional, dan sertifikat pelatihan resmi.', 'Official certifications, role credentials, and verified training records.');
  setText('#testimoni .scrap-intro', 'Ulasan nyata dari rekan kerja, atasan, atau klien. Pengunjung yang pernah berkolaborasi bisa langsung menuliskan rekomendasi di bawah ini.', 'Real reviews from teammates, mentors, or clients. Collaborators can sign in below to leave a verified recommendation.');
  setText('#note-auth-gate .mono-label', 'VERIFIKASI PENULIS ULASAN', 'REVIEWER VERIFICATION');
  setText('.auth-gate-text', 'Login dengan Google atau GitHub terlebih dahulu untuk mengirim testimoni. Nama akun akan otomatis terverifikasi.', 'Sign in with Google or GitHub to post a testimonial. Your account name is verified automatically.');
  setText('#btn-login-google', 'Login dengan Google', 'Sign in with Google');
  setText('#btn-login-github', 'Login dengan GitHub', 'Sign in with GitHub');
  setText('#btn-logout-auth', 'Keluar', 'Sign out');
  setText('label[for="note-message"]', 'ULASAN / REKOMENDASI', 'REVIEW / RECOMMENDATION');
  const noteMsgInput = document.getElementById('note-message');
  if (noteMsgInput) {
    noteMsgInput.placeholder = isEn
      ? 'Share your experience collaborating or feedback on my projects...'
      : 'Tulis pengalaman bekerja sama atau komentar terhadap proyek...';
  }
  setText('#btn-submit-note', 'Kirim Rekomendasi', 'Submit Review');

  // Contact & Footer links
  setText('#kontak .section-sub', 'Hubungi langsung untuk diskusi proyek, peluang kerja, atau kolaborasi teknis.', 'Reach out directly for project discussions, engineering roles, or technical collaborations.');
  const contactDts = document.querySelectorAll('.contact-item dt');
  const contactLabels = isEn
    ? ['TELEGRAM', 'PROFESSIONAL EMAIL', 'PROFILE & SOCIAL LINKS']
    : ['TELEGRAM', 'EMAIL PROFESIONAL', 'TAUTAN PROFIL & SOSIAL'];
  contactDts.forEach((dt, i) => { if (contactLabels[i]) dt.textContent = contactLabels[i]; });
  setText('#btn-copy-email', 'Salin Email', 'Copy Email');
  setText('#link-mailto', 'Kirim Email', 'Send Email');
  setText('.contact-links a[href="/resume"]', 'Buka Resume / CV', 'Open Resume / CV');
  const footerLinks = document.querySelectorAll('.zine-footer a');
  if (footerLinks[0]) footerLinks[0].textContent = isEn ? 'Privacy Policy' : 'Kebijakan Privasi';
  if (footerLinks[1]) footerLinks[1].textContent = isEn ? 'Back to top' : 'Kembali ke halaman sampul';

  renderAchievements();
  renderNotes();
  renderIndex();
  renderFilters();

  if (state.projects.length) {
    renderFeatured();
    renderArchive();
  }
}

function toggleLanguage() {
  const next = state.lang === 'id' ? 'en' : 'id';
  applyLanguage(next);
  showToast(next === 'en' ? 'Switched to English (EN)' : 'Bahasa diubah ke Indonesia (ID)');
}

btnLangToggle?.addEventListener('click', toggleLanguage);
sheetBtnLang?.addEventListener('click', () => {
  closeMobileSheet();
  toggleLanguage();
});

updateReadProgress();
loadHub().then(() => applyLanguage(state.lang));
loadGithubPulse();
