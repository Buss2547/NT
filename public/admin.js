(() => {
  'use strict';

  // --- App State ---
  let groups = [];
  let screens = [];
  let settings = { siteTitle: 'จัดการหน้าจอโฆษณา', screenAccessKey: '', globalBroadcastAll: false };
  let selectedGroupId = localStorage.getItem('ad_admin_group_id') || 'default';
  let serverClockOffset = 0;
  let adminWs = null;
  let selectedTheme = 'crimson';
  let lastPreviewKey = '';
  let lastBranchBarSig = '';
  let lastPlaylistSig = '';
  let lastPlaylistActiveId = null;
  let lastScreensSig = '';
  let lastTimeLabel = '';
  let lastClockDateStr = '';
  let lastMiniClockStr = '';
  let activeView = 'ads';
  let adsSubView = 'overview'; // 'overview' | 'detail'
  let lastOverviewOrderSig = '';
  const overviewCardMediaKeys = new Map();

  // --- DOM ---
  const branchOverviewSection = document.getElementById('branchOverviewSection');
  const branchOverviewGrid = document.getElementById('branchOverviewGrid');
  const branchDetailSection = document.getElementById('branchDetailSection');
  const btnBackToBranches = document.getElementById('btnBackToBranches');
  const btnOverviewAddBranch = document.getElementById('btnOverviewAddBranch');
  const btnOverviewAllOn = document.getElementById('btnOverviewAllOn');
  const btnOverviewAllOff = document.getElementById('btnOverviewAllOff');
  const siteTitleEl = document.getElementById('siteTitleEl');
  const workspaceContextTitle = document.getElementById('workspaceContextTitle');
  const studioClockTime = document.getElementById('studioClockTime');
  const studioClockDate = document.getElementById('studioClockDate');
  const wsDot = document.getElementById('wsDot');
  const wsText = document.getElementById('wsText');
  const branchPills = document.getElementById('branchPills');
  const btnQuickAddBranch = document.getElementById('btnQuickAddBranch');
  const badgeAdsCount = document.getElementById('badgeAdsCount');
  const badgeScreensCount = document.getElementById('badgeScreensCount');

  const npThumb = document.getElementById('npThumb');
  const tvOnAirTag = document.getElementById('tvOnAirTag');
  const npMiniClock = document.getElementById('npMiniClock');
  const npMiniTicker = document.getElementById('npMiniTicker');
  const npMiniTickerText = document.getElementById('npMiniTickerText');
  const npBadge = document.getElementById('npBadge');
  const npScopeTag = document.getElementById('npScopeTag');
  const npSlidePos = document.getElementById('npSlidePos');
  const npTitle = document.getElementById('npTitle');
  const npProgressBar = document.getElementById('npProgressBar');
  const npOnlineText = document.getElementById('npOnlineText');
  const npTimeText = document.getElementById('npTimeText');
  const btnPrev = document.getElementById('btnPrev');
  const btnPlayPause = document.getElementById('btnPlayPause');
  const btnNext = document.getElementById('btnNext');
  const btnResync = document.getElementById('btnResync');

  // KPI Telemetry Cards & Screens Hero Counter
  const kpiCardScreens = document.getElementById('kpiCardScreens');
  const kpiOnlineVal = document.getElementById('kpiOnlineVal');
  const headerOnlineDot = document.getElementById('headerOnlineDot');
  const screensHeroOnlineVal = document.getElementById('screensHeroOnlineVal');

  // Quick Broadcast Bar (Audio + Clock + Ticker)
  const btnQuickAudio = document.getElementById('btnQuickAudio');
  const quickAudioIcon = document.getElementById('quickAudioIcon');
  const quickAudioLabel = document.getElementById('quickAudioLabel');
  const btnQuickClock = document.getElementById('btnQuickClock');
  const quickClockLabel = document.getElementById('quickClockLabel');
  const quickTickerForm = document.getElementById('quickTickerForm');
  const quickTickerEnabled = document.getElementById('quickTickerEnabled');
  const quickTickerText = document.getElementById('quickTickerText');
  const btnSaveQuickTicker = document.getElementById('btnSaveQuickTicker');

  const playlistDropArea = document.getElementById('playlistDropArea');
  const playlistHeading = document.getElementById('playlistHeading');
  const playlistSubtitle = document.getElementById('playlistSubtitle');
  const branchHeaderTools = document.getElementById('branchHeaderTools');
  const btnRenameThisBranch = document.getElementById('btnRenameThisBranch');
  const btnDeleteThisBranch = document.getElementById('btnDeleteThisBranch');
  const quickFileInput = document.getElementById('quickFileInput');
  const btnAddMedia = document.getElementById('btnAddMedia');
  const btnAddMediaLabel = document.getElementById('btnAddMediaLabel');
  const btnOpenLive = document.getElementById('btnOpenLive');
  const btnOpenSpecial = document.getElementById('btnOpenSpecial');
  const uploadBanner = document.getElementById('uploadBanner');
  const uploadBannerText = document.getElementById('uploadBannerText');
  const uploadBannerPct = document.getElementById('uploadBannerPct');
  const uploadBannerBar = document.getElementById('uploadBannerBar');
  const playlistGrid = document.getElementById('playlistGrid');

  const globalBroadcastBar = document.getElementById('globalBroadcastBar');
  const globalBroadcastHint = document.getElementById('globalBroadcastHint');
  const btnGlobalAllOn = document.getElementById('btnGlobalAllOn');
  const btnGlobalAllOff = document.getElementById('btnGlobalAllOff');
  const globalOverrideBanner = document.getElementById('globalOverrideBanner');
  const btnExitGlobalOverride = document.getElementById('btnExitGlobalOverride');

  const screensSummary = document.getElementById('screensSummary');
  const screensList = document.getElementById('screensList');
  const btnReloadAll = document.getElementById('btnReloadAll');

  // Share Modal
  const btnOpenShare = document.getElementById('btnOpenShare');
  const btnShareFromScreens = document.getElementById('btnShareFromScreens');
  const shareBranchSelect = document.getElementById('shareBranchSelect');
  const shareDesc = document.getElementById('shareDesc');
  const screenUrlInput = document.getElementById('screenUrlInput');
  const btnCopyUrl = document.getElementById('btnCopyUrl');
  const openPreviewBtn = document.getElementById('openPreviewBtn');

  // Special Modal
  const specialModalTitle = document.getElementById('specialModalTitle');
  const announcementForm = document.getElementById('announcementForm');
  const annPreviewBox = document.getElementById('annPreviewBox');
  const annPrevTitle = document.getElementById('annPrevTitle');
  const annPrevSub = document.getElementById('annPrevSub');
  const annTitle = document.getElementById('annTitle');
  const annSubtitle = document.getElementById('annSubtitle');
  const annDuration = document.getElementById('annDuration');
  const themePicker = document.getElementById('themePicker');
  const webpageForm = document.getElementById('webpageForm');
  const webTitle = document.getElementById('webTitle');
  const webUrl = document.getElementById('webUrl');
  const webDuration = document.getElementById('webDuration');
  const livestreamForm = document.getElementById('livestreamForm');
  const liveTitle = document.getElementById('liveTitle');
  const liveUrl = document.getElementById('liveUrl');
  const liveKindBadge = document.getElementById('liveKindBadge');
  const liveTranscodeWrap = document.getElementById('liveTranscodeWrap');
  const liveTranscodeH264 = document.getElementById('liveTranscodeH264');
  const liveDuration = document.getElementById('liveDuration');
  const btnSubmitLive = document.getElementById('btnSubmitLive');

  // Edit Item Modal
  const editItemForm = document.getElementById('editItemForm');
  const editItemId = document.getElementById('editItemId');
  const editItemTitle = document.getElementById('editItemTitle');
  const editItemUrlField = document.getElementById('editItemUrlField');
  const editItemUrl = document.getElementById('editItemUrl');
  const editItemTranscodeField = document.getElementById('editItemTranscodeField');
  const editItemTranscode = document.getElementById('editItemTranscode');
  const editItemDuration = document.getElementById('editItemDuration');
  const editItemEnabled = document.getElementById('editItemEnabled');
  let editingItemType = '';

  // Branch Management & Reusable Modals
  const addBranchForm = document.getElementById('addBranchForm');
  const newBranchName = document.getElementById('newBranchName');
  const btnSubmitNewBranch = document.getElementById('btnSubmitNewBranch');
  const branchManageCount = document.getElementById('branchManageCount');
  const branchManageList = document.getElementById('branchManageList');
  const renameModalTitle = document.getElementById('renameModalTitle');
  const renameModalLabel = document.getElementById('renameModalLabel');
  const renameModalForm = document.getElementById('renameModalForm');
  const renameModalInput = document.getElementById('renameModalInput');
  const btnSubmitRename = document.getElementById('btnSubmitRename');
  const confirmModalTitle = document.getElementById('confirmModalTitle');
  const confirmNoticeBox = document.getElementById('confirmNoticeBox');
  const confirmTitle = document.getElementById('confirmTitle');
  const confirmDesc = document.getElementById('confirmDesc');
  const btnConfirmAction = document.getElementById('btnConfirmAction');
  let pendingRenameHandler = null;
  let pendingConfirmHandler = null;

  // Settings Modal
  const btnOpenSettings = document.getElementById('btnOpenSettings');
  const btnTopLogout = document.getElementById('btnTopLogout');
  const displaySettingsTitle = document.getElementById('displaySettingsTitle');
  const displaySettingsForm = document.getElementById('displaySettingsForm');
  const cfgTickerEnabled = document.getElementById('cfgTickerEnabled');
  const cfgTickerText = document.getElementById('cfgTickerText');
  const cfgTickerSpeed = document.getElementById('cfgTickerSpeed');
  const cfgTickerSpeedVal = document.getElementById('cfgTickerSpeedVal');
  const cfgFitMode = document.getElementById('cfgFitMode');
  const cfgTransition = document.getElementById('cfgTransition');
  const cfgShowClock = document.getElementById('cfgShowClock');
  const cfgMuted = document.getElementById('cfgMuted');
  const systemSettingsForm = document.getElementById('systemSettingsForm');
  const sysSiteTitle = document.getElementById('sysSiteTitle');
  const sysScreenKey = document.getElementById('sysScreenKey');
  const passwordForm = document.getElementById('passwordForm');
  const logoutBtn = document.getElementById('logoutBtn');
  const recoveryKeyForm = document.getElementById('recoveryKeyForm');
  const recoveryStatusBadge = document.getElementById('recoveryStatusBadge');
  const rkCurrentPw = document.getElementById('rkCurrentPw');
  const rkNewKey = document.getElementById('rkNewKey');
  const btnGenRecoveryKey = document.getElementById('btnGenRecoveryKey');
  const btnCopyRecoveryKey = document.getElementById('btnCopyRecoveryKey');
  const btnSaveRecoveryKey = document.getElementById('btnSaveRecoveryKey');
  const toastContainer = document.getElementById('toastContainer');

  // --- Helpers ---
  function toast(message, isError = false) {
    const el = document.createElement('div');
    el.className = `toast${isError ? ' error' : ''}`;
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.add('hidden');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const openModals = Array.from(document.querySelectorAll('.modal-backdrop:not(.hidden)'));
    if (openModals.length > 0) {
      openModals[openModals.length - 1].classList.add('hidden');
    }
  });

  async function api(url, options = {}) {
    const hasBody = options.body !== undefined && options.body !== null;
    const res = await fetch(url, {
      ...options,
      headers: {
        ...(hasBody && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
    if (res.status === 401) {
      window.location.href = '/login';
      throw new Error('กรุณาเข้าสู่ระบบใหม่');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
    return data;
  }

  function getCurrentGroup() {
    let g = groups.find((x) => x.id === selectedGroupId);
    if (!g && groups.length > 0) {
      g = groups[0];
      selectedGroupId = g.id;
    }
    return g || null;
  }

  function getEffectiveItems(g) {
    if (!g) return [];
    if (Array.isArray(g.effectiveItems)) return g.effectiveItems;
    return (g.items || []).filter((it) => it.enabled !== false);
  }

  function buildScreenUrl(groupId) {
    const base = `${window.location.origin}/screen`;
    const params = new URLSearchParams();
    if (groupId && groupId !== 'default') params.set('group', groupId);
    if (settings.screenAccessKey) params.set('key', settings.screenAccessKey);
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  }

  // --- Crisp Inline SVG Icons ---
  const ICONS = {
    globe: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    store: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0"/><path d="M5 11v9h14v-9"/></svg>',
    x: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    play: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/></svg>',
    pause: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" fill="currentColor" stroke="none"/></svg>',
    left: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>',
    right: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
    edit: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    trash: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    clock: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    refresh: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
    tv: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    tvLg: '<svg class="ic-lg" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    tablet: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
    laptop: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/></svg>',
    uploadLg: '<svg class="ic-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    megaphone: '<svg class="ic-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
    megaphoneSm: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
    volOn: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    volOff: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    cameraLg: '<svg class="ic-lg" viewBox="0 0 24 24" aria-hidden="true"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>',
    cameraSm: '<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>'
  };

  function deviceIconSvg(deviceType) {
    if (deviceType === 'iPad' || deviceType === 'iPhone') return ICONS.tablet;
    if (deviceType === 'Android') return ICONS.tv;
    return ICONS.laptop;
  }

  function formatAgo(ts) {
    if (!ts) return 'ออฟไลน์';
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 60) return 'เพิ่งออฟไลน์';
    if (sec < 3600) return `ออฟไลน์ ${Math.floor(sec / 60)} นาทีที่แล้ว`;
    return `ออฟไลน์ ${Math.floor(sec / 3600)} ชม.ที่แล้ว`;
  }

  function countReceivingScreens(group) {
    if (!group) return 0;
    if (group.id === 'default') {
      return screens.filter((s) => s.online).length;
    }
    return screens.filter((s) => s.online && s.groupId === group.id).length;
  }

  // --- Mode Switch (2 Simple Views) ---
  function updateWorkspaceContextTitle() {
    if (!workspaceContextTitle) return;
    if (activeView === 'screens') {
      workspaceContextTitle.textContent = 'ทีวีทั้งหมด';
      return;
    }
    const g = getCurrentGroup();
    workspaceContextTitle.textContent =
      !g || g.id === 'default' ? 'สาขาหลักสกลนคร' : `สาขา: ${g.name}`;
  }

  function pauseHiddenVideos() {
    const showOverview = activeView === 'ads' && adsSubView === 'overview' && !document.hidden;
    const showDetail = activeView === 'ads' && adsSubView === 'detail' && !document.hidden;

    if (branchOverviewGrid) {
      branchOverviewGrid.querySelectorAll('video').forEach((v) => {
        try {
          if (showOverview) {
            if (v.dataset.wantPlay !== '0' && v.paused) v.play().catch(() => {});
          } else if (!v.paused) {
            v.pause();
          }
        } catch (_) {}
      });
    }
    if (npThumb) {
      const nv = npThumb.querySelector('video');
      if (nv) {
        try {
          if (showDetail) {
            if (nv.dataset.wantPlay !== '0' && nv.paused) nv.play().catch(() => {});
          } else if (!nv.paused) {
            nv.pause();
          }
        } catch (_) {}
      }
    }
  }

  function showBranchOverview() {
    adsSubView = 'overview';
    if (branchOverviewSection) branchOverviewSection.classList.remove('hidden');
    if (branchDetailSection) branchDetailSection.classList.add('hidden');
    renderBranchOverview();
    tickOverviewProgress();
    pauseHiddenVideos();
  }

  function openBranchDetail(groupId) {
    selectedGroupId = groupId || 'default';
    localStorage.setItem('ad_admin_group_id', selectedGroupId);
    adsSubView = 'detail';
    if (branchOverviewSection) branchOverviewSection.classList.add('hidden');
    if (branchDetailSection) branchDetailSection.classList.remove('hidden');
    renderAll(true);
    pauseHiddenVideos();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function switchView(viewName) {
    const targetName = viewName === 'screens' ? 'screens' : 'ads';
    activeView = targetName;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === targetName);
    });
    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${targetName}`);
    });
    updateWorkspaceContextTitle();
    if (targetName === 'ads') {
      if (adsSubView === 'overview') {
        renderBranchOverview();
        tickOverviewProgress();
      } else {
        tickProgressBar();
      }
    }
    pauseHiddenVideos();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      updateStudioClock();
      tickProgressBar();
      tickOverviewProgress();
    }
    pauseHiddenVideos();
  });

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'ads' && activeView === 'ads' && adsSubView === 'detail') {
        showBranchOverview();
      } else {
        switchView(btn.dataset.view);
      }
    });
  });

  if (btnBackToBranches) {
    btnBackToBranches.addEventListener('click', showBranchOverview);
  }
  if (btnOverviewAddBranch) {
    btnOverviewAddBranch.addEventListener('click', () => openBranchModal());
  }
  if (btnOverviewAllOn) {
    btnOverviewAllOn.addEventListener('click', () => setGlobalBroadcastAll(true));
  }
  if (btnOverviewAllOff) {
    btnOverviewAllOff.addEventListener('click', () => setGlobalBroadcastAll(false));
  }

  // Special Modal Sub-tabs
  function selectSpecialTab(spName) {
    document.querySelectorAll('.pill-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.sp === spName);
    });
    document.querySelectorAll('.sp-panel').forEach((p) => p.classList.remove('active'));
    const target =
      spName === 'webpage'
        ? webpageForm
        : spName === 'livestream'
          ? livestreamForm
          : announcementForm;
    if (target) target.classList.add('active');
  }

  document.querySelectorAll('.pill-tab').forEach((btn) => {
    btn.addEventListener('click', () => selectSpecialTab(btn.dataset.sp));
  });

  function detectLiveUrlKindClient(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (/^rtsps?:\/\//i.test(s)) return { kind: 'rtsp', label: 'กล้องวงจรปิด (RTSP)' };
    if (/youtube\.com|youtu\.be/i.test(s)) return { kind: 'youtube', label: 'YouTube Live (เต็มจออัตโนมัติ)' };
    if (/\.m3u8(\?|#|$)/i.test(s)) return { kind: 'hls', label: 'สตรีมสด HLS (.m3u8)' };
    if (/\.mjpg|\.mjpeg|mjpeg|videostream\.cgi|nphmotionjpeg/i.test(s)) return { kind: 'mjpeg', label: 'กล้อง MJPEG' };
    if (/^https?:\/\//i.test(s)) return { kind: 'iframe', label: 'ลิงก์หน้าเว็บถ่ายทอดสด' };
    return null;
  }

  function updateLiveUrlPreviewHint() {
    if (!liveUrl || !liveKindBadge || !liveTranscodeWrap) return;
    const detected = detectLiveUrlKindClient(liveUrl.value);
    if (detected) {
      liveKindBadge.textContent = detected.label;
      liveKindBadge.classList.remove('hidden');
      liveTranscodeWrap.classList.toggle('hidden', detected.kind !== 'rtsp');
    } else {
      liveKindBadge.classList.add('hidden');
      liveTranscodeWrap.classList.add('hidden');
    }
  }
  if (liveUrl) liveUrl.addEventListener('input', updateLiveUrlPreviewHint);

  document.querySelectorAll('[data-live-dur]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (liveDuration) liveDuration.value = btn.dataset.liveDur;
    });
  });

  document.querySelectorAll('[data-edit-dur]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (editItemDuration) editItemDuration.value = btn.dataset.editDur;
    });
  });

  if (editItemUrl) {
    editItemUrl.addEventListener('input', () => {
      if (editingItemType === 'livestream' && editItemTranscodeField) {
        editItemTranscodeField.classList.toggle('hidden', !/^rtsps?:\/\//i.test(editItemUrl.value.trim()));
      }
    });
  }

  function updateAnnPreview() {
    annPreviewBox.className = `ann-mini-preview theme-${selectedTheme}`;
    annPrevTitle.textContent = annTitle.value.trim() || 'ตัวอย่างหัวข้อประกาศ';
    annPrevSub.textContent = annSubtitle.value.trim() || 'ข้อความรายละเอียดเพิ่มเติม';
  }
  annTitle.addEventListener('input', updateAnnPreview);
  annSubtitle.addEventListener('input', updateAnnPreview);
  themePicker.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch');
    if (!btn) return;
    selectedTheme = btn.dataset.theme;
    themePicker.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    updateAnnPreview();
  });

  cfgTickerSpeed.addEventListener('input', () => {
    cfgTickerSpeedVal.textContent = cfgTickerSpeed.value;
  });

  // --- Render Branch Switcher Bar ---
  function renderBranchBar() {
    const branchSig = [
      selectedGroupId,
      groups.map((g) => `${g.id}|${g.name}|${(g.items || []).length}`).join(';')
    ].join('::');

    const branchModalEl = document.getElementById('branchModal');
    if (branchModalEl && !branchModalEl.classList.contains('hidden')) {
      renderBranchManageList();
    }

    if (branchSig === lastBranchBarSig) return;
    lastBranchBarSig = branchSig;

    const frag = document.createDocumentFragment();
    for (const g of groups) {
      const isGlobal = g.id === 'default';
      const isActive = g.id === selectedGroupId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `branch-pill${isGlobal ? ' is-global' : ''}${isActive ? ' active' : ''}`;
      btn.innerHTML = isGlobal ? ICONS.globe : ICONS.store;

      const label = document.createElement('span');
      label.textContent = isGlobal ? 'สาขาหลักสกลนคร' : g.name;
      btn.appendChild(label);

      const cnt = document.createElement('span');
      cnt.className = 'pill-dot';
      cnt.textContent = String((g.items || []).length);
      btn.appendChild(cnt);

      btn.addEventListener('click', () => {
        selectedGroupId = g.id;
        localStorage.setItem('ad_admin_group_id', selectedGroupId);
        if (activeView !== 'ads') switchView('ads');
        renderAll(true);
      });

      frag.appendChild(btn);
    }
    branchPills.replaceChildren(frag);

    // Update Share modal branch selector
    const prevShareVal = shareBranchSelect.value;
    const shareFrag = document.createDocumentFragment();
    for (const g of groups) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent =
        g.id === 'default'
          ? 'สาขาหลักสกลนคร'
          : g.name;
      shareFrag.appendChild(opt);
    }
    shareBranchSelect.replaceChildren(shareFrag);
    const cur = getCurrentGroup();
    const targetShareId = groups.some((g) => g.id === prevShareVal) ? prevShareVal : (cur ? cur.id : 'default');
    shareBranchSelect.value = targetShareId;
    updateShareModalUrl();
  }

  function renderBranchManageList() {
    if (!branchManageList) return;
    if (branchManageCount) branchManageCount.textContent = String(groups.length);
    branchManageList.innerHTML = '';

    for (const g of groups) {
      const isGlobal = g.id === 'default';
      const itemCount = (g.items || []).length;
      const screenCount = screens.filter((s) => s.groupId === g.id).length;
      const onlineCount = screens.filter((s) => s.online && s.groupId === g.id).length;

      const row = document.createElement('div');
      row.className = 'branch-manage-row';

      const info = document.createElement('div');
      info.className = 'branch-manage-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'branch-manage-name';
      nameEl.innerHTML = isGlobal ? ICONS.globe : ICONS.store;
      const nameTxt = document.createElement('span');
      nameTxt.textContent = isGlobal ? 'สาขาหลักสกลนคร' : g.name;
      nameEl.appendChild(nameTxt);

      const metaEl = document.createElement('div');
      metaEl.className = 'branch-manage-meta';
      metaEl.textContent = `${itemCount} สื่อ • ออนไลน์ ${onlineCount}/${screenCount} จอ`;

      info.appendChild(nameEl);
      info.appendChild(metaEl);
      row.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'branch-manage-actions';

      const btnView = document.createElement('button');
      btnView.type = 'button';
      btnView.className = 'btn btn-outline btn-sm';
      btnView.textContent = 'เปิดดู';
      btnView.addEventListener('click', () => {
        closeModal('branchModal');
        if (activeView !== 'ads') switchView('ads');
        openBranchDetail(g.id);
      });
      actions.appendChild(btnView);

      if (isGlobal) {
        const tag = document.createElement('span');
        tag.className = 'branch-default-tag';
        tag.textContent = 'สาขาหลัก';
        actions.appendChild(tag);
      } else {
        const btnRename = document.createElement('button');
        btnRename.type = 'button';
        btnRename.className = 'btn btn-outline btn-sm';
        btnRename.innerHTML = `${ICONS.edit}<span>แก้ชื่อ</span>`;
        btnRename.addEventListener('click', () => openRenameBranchModal(g));
        actions.appendChild(btnRename);

        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'btn btn-danger-soft btn-sm';
        btnDel.innerHTML = `${ICONS.trash}<span>ลบ</span>`;
        btnDel.addEventListener('click', () => openDeleteBranchModal(g));
        actions.appendChild(btnDel);
      }

      row.appendChild(actions);
      branchManageList.appendChild(row);
    }
  }

  function updateShareModalUrl() {
    const id = shareBranchSelect.value || 'default';
    const g = groups.find((x) => x.id === id);
    const url = buildScreenUrl(id);
    screenUrlInput.value = url;
    openPreviewBtn.href = url;
    if (g && g.id !== 'default') {
      shareDesc.textContent = `ลิงก์สำหรับจอของ "${g.name}"`;
    } else {
      shareDesc.textContent = 'ลิงก์สำหรับจอสาขาหลักสกลนคร';
    }
  }
  shareBranchSelect.addEventListener('change', updateShareModalUrl);

  // --- Render Now Playing ---
  function renderNowPlaying() {
    const g = getCurrentGroup();
    if (!g) return;
    const effective = getEffectiveItems(g);
    const onlineCount = countReceivingScreens(g);

    const isGlobalOverride = Boolean(settings.globalBroadcastAll);
    npOnlineText.textContent =
      g.id === 'default'
        ? isGlobalOverride
          ? `กำลังฉายเหมือนกันทุกสาขา • ทีวีออนไลน์ ${onlineCount} จอ`
          : `ทีวีที่กำลังรับชม ${onlineCount} จอ`
        : isGlobalOverride
          ? `ทีวี "${g.name}" (${onlineCount} จอ) • กำลังฉายสาขาหลักสกลนครอยู่`
          : `ทีวี "${g.name}" ออนไลน์ ${onlineCount} จอ`;

    if (g.mode === 'paused') {
      npBadge.className = 'status-badge paused';
      npBadge.textContent = 'หยุดพักอยู่';
      btnPlayPause.innerHTML = `${ICONS.play}<span>เล่นต่อ</span>`;
    } else if (effective.length === 0) {
      npBadge.className = 'status-badge live';
      npBadge.innerHTML = '<span class="live-dot"></span><span>พร้อมฉาย (รอเพิ่มสื่อ)</span>';
      btnPlayPause.innerHTML = `${ICONS.pause}<span>หยุดพัก</span>`;
    } else {
      const curActive = effective[g.currentIndex % effective.length];
      const isLiveItem = Boolean(curActive && curActive.type === 'livestream');
      npBadge.className = `status-badge ${isLiveItem ? 'is-livestream' : 'live'}`;
      npBadge.innerHTML = '';
      if (isLiveItem) {
        const dot = document.createElement('span');
        dot.className = 'live-dot-red';
        dot.setAttribute('aria-hidden', 'true');
        npBadge.appendChild(dot);
        npBadge.appendChild(
          document.createTextNode(
            g.id === 'default' && isGlobalOverride
              ? 'กำลังไลฟ์สดทุกจอ'
              : `กำลังไลฟ์สด (${itemTypeLabel('livestream', curActive)})`
          )
        );
      } else {
        const eq = document.createElement('span');
        eq.className = 'eq-bars';
        eq.setAttribute('aria-hidden', 'true');
        eq.innerHTML = '<i></i><i></i><i></i>';
        npBadge.appendChild(eq);
        npBadge.appendChild(
          document.createTextNode(
            g.id === 'default'
              ? isGlobalOverride
                ? 'กำลังฉายเหมือนกันทุกจอ'
                : 'กำลังฉายบนทีวี'
              : `กำลังฉาย (${g.name})`
          )
        );
      }
      btnPlayPause.innerHTML = `${ICONS.pause}<span>หยุดพัก</span>`;
    }

    if (tvOnAirTag) {
      if (effective.length === 0) {
        tvOnAirTag.className = 'tv-onair-tag is-idle';
        tvOnAirTag.innerHTML = '<span class="onair-dot"></span>STANDBY';
      } else if (g.mode === 'paused') {
        tvOnAirTag.className = 'tv-onair-tag is-paused';
        tvOnAirTag.innerHTML = '<span class="onair-dot"></span>PAUSED';
      } else {
        tvOnAirTag.className = 'tv-onair-tag';
        tvOnAirTag.innerHTML = '<span class="onair-dot"></span>ON AIR';
      }
    }

    if (effective.length === 0) {
      npTitle.textContent = 'ยังไม่มีสื่อในรายการ';
      npSlidePos.textContent = 'รายการที่ 0 / 0';
      npTimeText.textContent = '0 / 0 วิ';
      lastTimeLabel = '0 / 0 วิ';
      npProgressBar.style.transform = 'scaleX(0)';
      npScopeTag.classList.add('hidden');
      if (lastPreviewKey !== 'empty') {
        lastPreviewKey = 'empty';
        npThumb.className = 'live-preview';
        npThumb.innerHTML = ICONS.tvLg;
      }
      return;
    }

    const idx = g.currentIndex % effective.length;
    const active = effective[idx];
    npTitle.textContent = active.title || '(ไม่มีชื่อ)';
    npSlidePos.textContent = `รายการที่ ${idx + 1} / ${effective.length}`;

    if (g.id !== 'default') {
      npScopeTag.classList.remove('hidden');
      if (active._scope === 'global') {
        npScopeTag.className = 'scope-tag';
        npScopeTag.textContent = 'สาขาหลักสกลนคร';
      } else {
        npScopeTag.className = 'scope-tag branch';
        npScopeTag.textContent = g.name;
      }
    } else {
      npScopeTag.classList.add('hidden');
    }

    const previewKey = `${active.id}|${active.url || ''}|${active.bgTheme || ''}`;
    if (previewKey !== lastPreviewKey) {
      lastPreviewKey = previewKey;
      npThumb.className = 'live-preview';
      npThumb.innerHTML = '';
      if (active.type === 'image' && active.url) {
        const img = document.createElement('img');
        img.src = active.url;
        npThumb.appendChild(img);
      } else if (active.type === 'video' && active.url) {
        const vid = buildSyncedPreviewVideo(active.url, g, activeView === 'ads' && adsSubView === 'detail');
        npThumb.appendChild(vid);
      } else if (active.type === 'livestream') {
        if (active.streamKind === 'youtube' && active.videoId) {
          const img = document.createElement('img');
          const vidId = encodeURIComponent(active.videoId);
          img.src = `https://img.youtube.com/vi/${vidId}/maxresdefault.jpg`;
          img.onerror = () => {
            if (!img.dataset.fb) {
              img.dataset.fb = '1';
              img.src = `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`;
            }
          };
          npThumb.appendChild(img);
        } else if (active.streamKind === 'rtsp' && active.streamKey) {
          const img = document.createElement('img');
          img.dataset.rtspKey = active.streamKey;
          img.src = `/api/live/rtsp/${encodeURIComponent(active.streamKey)}/frame.jpeg?t=${Date.now()}`;
          npThumb.appendChild(img);
        } else {
          npThumb.innerHTML = ICONS.cameraLg;
        }
      } else if (active.type === 'announcement') {
        npThumb.classList.add(`theme-${active.bgTheme || 'ocean'}`);
        npThumb.innerHTML = ICONS.megaphone;
      } else {
        npThumb.innerHTML = ICONS.globe;
      }
    } else {
      const existingVid = npThumb.querySelector('video');
      if (existingVid) syncPreviewVideoToGroup(existingVid, g, activeView === 'ads' && adsSubView === 'detail');
    }
  }

  function getGroupElapsedSec(group) {
    if (!group) return 0;
    const raw =
      group.mode === 'paused'
        ? (group.pausedElapsedMs || 0) / 1000
        : (Date.now() + serverClockOffset - (group.itemStartedAt || Date.now())) / 1000;
    return Math.max(0, raw);
  }

  function syncPreviewVideoToGroup(vid, sourceGroup, shouldPlay) {
    if (!vid || !sourceGroup) return;
    const isPaused = sourceGroup.mode === 'paused';
    vid.dataset.wantPlay = isPaused ? '0' : '1';
    const elapsed = getGroupElapsedSec(sourceGroup);
    if (Number.isFinite(vid.duration) && vid.duration > 0.5) {
      const target = elapsed % vid.duration;
      if (Math.abs(vid.currentTime - target) > 2.2) {
        try { vid.currentTime = target; } catch (_) {}
      }
    }
    try {
      if (shouldPlay && !isPaused && !document.hidden) {
        if (vid.paused) vid.play().catch(() => {});
      } else if (!vid.paused) {
        vid.pause();
      }
    } catch (_) {}
  }

  function buildSyncedPreviewVideo(url, sourceGroup, shouldPlay) {
    const vid = document.createElement('video');
    vid.src = url;
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.setAttribute('muted', '');
    vid.setAttribute('playsinline', '');
    vid.addEventListener('loadedmetadata', () => {
      const elapsed = getGroupElapsedSec(sourceGroup);
      if (Number.isFinite(vid.duration) && vid.duration > 0.5) {
        try { vid.currentTime = elapsed % vid.duration; } catch (_) {}
      }
      syncPreviewVideoToGroup(vid, sourceGroup, shouldPlay);
    }, { once: true });
    return vid;
  }

  function resolveBranchPlayback(group) {
    const globalGroup = groups.find((x) => x.id === 'default') || groups[0] || null;
    const globalItems = getEffectiveItems(globalGroup);
    if (settings.globalBroadcastAll && globalGroup && globalItems.length > 0) {
      return { sourceGroup: globalGroup, items: globalItems, isOverride: group.id !== 'default', isFallback: false };
    }
    const ownItems = getEffectiveItems(group);
    if (group.id !== 'default' && ownItems.length === 0 && globalGroup && globalItems.length > 0) {
      return { sourceGroup: globalGroup, items: globalItems, isOverride: false, isFallback: true };
    }
    return { sourceGroup: group, items: ownItems, isOverride: false, isFallback: false };
  }

  function renderBranchOverview() {
    if (!branchOverviewGrid) return;
    branchOverviewGrid.classList.toggle('is-3col', groups.length >= 5);
    const orderSig = groups.map((g) => g.id).join('|');
    if (orderSig !== lastOverviewOrderSig) {
      lastOverviewOrderSig = orderSig;
      overviewCardMediaKeys.clear();
      const frag = document.createDocumentFragment();
      for (const g of groups) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `branch-live-card${g.id === 'default' ? ' is-global-card' : ''}`;
        card.dataset.groupId = g.id;
        card.innerHTML = `
          <div class="branch-live-screen">
            <div class="branch-live-media"></div>
            <div class="badge-tl"></div>
            <div class="badge-tr"></div>
            <div class="branch-live-progress"><div class="branch-live-progress-fill"></div></div>
          </div>
          <div class="branch-live-body">
            <div class="branch-live-info">
              <div class="branch-live-name"></div>
              <div class="branch-live-now"></div>
            </div>
            <span class="branch-live-cta">จัดการ →</span>
          </div>
        `;
        card.addEventListener('click', () => openBranchDetail(g.id));
        frag.appendChild(card);
      }
      branchOverviewGrid.replaceChildren(frag);
    }

    const isOverviewVisible = activeView === 'ads' && adsSubView === 'overview';
    for (const g of groups) {
      const card = branchOverviewGrid.querySelector(`.branch-live-card[data-group-id="${CSS.escape(g.id)}"]`);
      if (!card) continue;

      const { sourceGroup, items, isOverride, isFallback } = resolveBranchPlayback(g);
      const active = items.length > 0 ? items[sourceGroup.currentIndex % items.length] : null;
      const onlineCount = countReceivingScreens(g);

      const nameEl = card.querySelector('.branch-live-name');
      if (nameEl) {
        nameEl.innerHTML = g.id === 'default' ? `${ICONS.globe}<span>สาขาหลักสกลนคร</span>` : `${ICONS.store}<span></span>`;
        if (g.id !== 'default') nameEl.querySelector('span').textContent = g.name;
      }

      const tl = card.querySelector('.badge-tl');
      if (tl) {
        if (!active) {
          tl.innerHTML = '<span class="chip">รอเพิ่มสื่อ</span>';
        } else if (sourceGroup.mode === 'paused') {
          tl.innerHTML = '<span class="chip chip-paused">หยุดพัก</span>';
        } else if (active.type === 'livestream') {
          const liveTag = itemTypeLabel('livestream', active);
          const suffix = isOverride ? ' • สาขาหลัก' : '';
          tl.innerHTML = `<span class="chip chip-live-red"><span class="live-dot-red" aria-hidden="true"></span>กำลังไลฟ์สด (${liveTag}${suffix})</span>`;
        } else if (isOverride) {
          tl.innerHTML = '<span class="chip chip-override"><span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>ฉายสาขาหลัก</span>';
        } else if (isFallback) {
          tl.innerHTML = '<span class="chip"><span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>ใช้สาขาหลัก</span>';
        } else {
          tl.innerHTML = '<span class="chip chip-online"><span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>กำลังฉาย</span>';
        }
      }

      const tr = card.querySelector('.badge-tr');
      if (tr) {
        tr.innerHTML = `<span class="chip${onlineCount > 0 ? ' chip-online' : ''}">ทีวี ${onlineCount} จอ</span>`;
      }

      const mediaKey = active
        ? `${active.id}|${active.url || ''}|${active.streamKey || ''}|${active.videoId || ''}|${active.bgTheme || ''}`
        : 'empty';
      const mediaBox = card.querySelector('.branch-live-media');
      if (mediaBox && overviewCardMediaKeys.get(g.id) !== mediaKey) {
        overviewCardMediaKeys.set(g.id, mediaKey);
        mediaBox.className = 'branch-live-media';
        mediaBox.innerHTML = '';
        if (!active) {
          mediaBox.innerHTML = ICONS.tvLg;
        } else if (active.type === 'video' && active.url) {
          mediaBox.appendChild(buildSyncedPreviewVideo(active.url, sourceGroup, isOverviewVisible));
        } else if (active.type === 'image' && active.url) {
          const img = document.createElement('img');
          img.src = active.url;
          img.alt = active.title || '';
          img.loading = 'lazy';
          mediaBox.appendChild(img);
        } else if (active.type === 'livestream') {
          if (active.streamKind === 'youtube' && active.videoId) {
            const img = document.createElement('img');
            const vidId = encodeURIComponent(active.videoId);
            img.src = `https://img.youtube.com/vi/${vidId}/maxresdefault.jpg`;
            img.onerror = () => {
              if (!img.dataset.fb) {
                img.dataset.fb = '1';
                img.src = `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`;
              }
            };
            mediaBox.appendChild(img);
          } else if (active.streamKind === 'rtsp' && active.streamKey) {
            const img = document.createElement('img');
            img.src = `/api/live/rtsp/${encodeURIComponent(active.streamKey)}/frame.jpeg?t=${Date.now()}`;
            img.onerror = () => {
              mediaBox.innerHTML = `<div class="live-card-thumb">${ICONS.cameraLg}<span class="live-card-thumb-badge"><span class="onair-dot"></span>กำลังไลฟ์สด • กล้องสด</span></div>`;
            };
            mediaBox.appendChild(img);
          } else {
            mediaBox.innerHTML = `<div class="live-card-thumb">${ICONS.cameraLg}<span class="live-card-thumb-badge"><span class="onair-dot"></span>กำลังไลฟ์สด</span></div>`;
          }
        } else if (active.type === 'announcement') {
          mediaBox.classList.add(`theme-${active.bgTheme || 'ocean'}`);
          const txt = document.createElement('div');
          txt.className = 'media-thumb-text';
          txt.textContent = active.title || 'ป้ายข้อความ';
          mediaBox.appendChild(txt);
        } else {
          const txt = document.createElement('div');
          txt.className = 'media-thumb-text';
          txt.textContent = `🌐 ${active.title || 'หน้าเว็บ'}`;
          mediaBox.appendChild(txt);
        }
      } else if (mediaBox) {
        const vid = mediaBox.querySelector('video');
        if (vid) syncPreviewVideoToGroup(vid, sourceGroup, isOverviewVisible);
      }
    }
    tickOverviewProgress();
  }

  function tickOverviewProgress() {
    if (document.hidden || activeView !== 'ads' || adsSubView !== 'overview' || !branchOverviewGrid) return;
    for (const g of groups) {
      const card = branchOverviewGrid.querySelector(`.branch-live-card[data-group-id="${CSS.escape(g.id)}"]`);
      if (!card) continue;
      const { sourceGroup, items } = resolveBranchPlayback(g);
      const fill = card.querySelector('.branch-live-progress-fill');
      const nowEl = card.querySelector('.branch-live-now');
      if (items.length === 0) {
        if (fill) fill.style.transform = 'scaleX(0)';
        if (nowEl) nowEl.textContent = 'ยังไม่มีสื่อในสาขานี้';
        continue;
      }
      const active = items[sourceGroup.currentIndex % items.length];
      const totalSec = Math.max(2, Number(active.durationSec) || 10);
      const elapsedSec = Math.min(totalSec, getGroupElapsedSec(sourceGroup));
      const ratio = Math.max(0, Math.min(1, elapsedSec / totalSec));
      if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      if (nowEl) {
        const label = `${active.title || '(ไม่มีชื่อ)'} • ${formatClockSec(elapsedSec)} / ${formatClockSec(totalSec)}`;
        if (nowEl.textContent !== label) nowEl.textContent = label;
      }
      const vid = card.querySelector('video');
      if (vid && sourceGroup.mode !== 'paused') {
        syncPreviewVideoToGroup(vid, sourceGroup, true);
      }
    }
  }

  function tickProgressBar() {
    if (document.hidden || activeView !== 'ads') return;
    if (adsSubView === 'overview') {
      tickOverviewProgress();
      return;
    }
    const g = getCurrentGroup();
    if (!g) return;
    const effective = getEffectiveItems(g);
    if (effective.length === 0) return;

    const idx = g.currentIndex % effective.length;
    const active = effective[idx];
    const totalSec = Math.max(2, Number(active.durationSec) || 10);
    let elapsedSec =
      g.mode === 'paused'
        ? (g.pausedElapsedMs || 0) / 1000
        : (Date.now() + serverClockOffset - (g.itemStartedAt || Date.now())) / 1000;
    elapsedSec = Math.max(0, Math.min(totalSec, elapsedSec));
    const ratio = Math.max(0, Math.min(1, elapsedSec / totalSec));
    npProgressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    const nextLabel = `${formatClockSec(elapsedSec)} / ${formatClockSec(totalSec)}`;
    if (nextLabel !== lastTimeLabel) {
      lastTimeLabel = nextLabel;
      npTimeText.textContent = nextLabel;
    }
    const nv = npThumb && npThumb.querySelector('video');
    if (nv) syncPreviewVideoToGroup(nv, g, true);
  }
  setInterval(tickProgressBar, 250);

  function formatClockSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    if (s < 60) return `${s} วิ`;
    if (s >= 3600) {
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const rem = s % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function formatDurationThai(sec) {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s} วิ`;
    if (s >= 3600) {
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      return m > 0 ? `${h} ชม. ${m} นาที` : `${h} ชม.`;
    }
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m} นาที ${rem} วิ` : `${m} นาที`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function itemTypeLabel(type, item = null) {
    if (type === 'video') return 'วิดีโอ';
    if (type === 'image') return 'รูปภาพ';
    if (type === 'livestream') {
      const k = item && item.streamKind;
      if (k === 'rtsp') return 'กล้องสด';
      if (k === 'youtube') return 'YouTube';
      if (k === 'hls') return 'ไลฟ์สด';
      if (k === 'mjpeg') return 'กล้องสด';
      return 'ไลฟ์สด';
    }
    if (type === 'webpage') return 'หน้าเว็บ';
    return 'ป้ายข้อความ';
  }

  function updateStudioClock() {
    if (document.hidden) return;
    const d = new Date(Date.now() + serverClockOffset);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    if (studioClockTime) {
      studioClockTime.textContent = `${hh}:${mm}:${ss}`;
    }
    if (studioClockDate) {
      let nextDateStr = '';
      try {
        nextDateStr = d.toLocaleDateString('th-TH', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        });
      } catch (_) {
        nextDateStr = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() + 543}`;
      }
      if (nextDateStr !== lastClockDateStr) {
        lastClockDateStr = nextDateStr;
        studioClockDate.textContent = nextDateStr;
      }
    }
    const hm = `${hh}:${mm}`;
    if (npMiniClock && hm !== lastMiniClockStr) {
      lastMiniClockStr = hm;
      npMiniClock.textContent = hm;
    }
  }
  updateStudioClock();
  setInterval(updateStudioClock, 1000);

  function patchPlaylistActiveCards(activeId, isGlobal) {
    lastPlaylistActiveId = activeId || null;
    const cards = playlistGrid.querySelectorAll('.media-card[data-item-id]');
    cards.forEach((card) => {
      const enabled = card.dataset.enabled !== '0';
      const isAct = enabled && card.dataset.itemId === activeId;
      const wasAct = card.classList.contains('is-active');
      if (isAct === wasAct) return;
      card.classList.toggle('is-active', isAct);

      const tl = card.querySelector('.badge-tl');
      if (tl) {
        const existingLive = tl.querySelector('.chip-live');
        if (isAct && !existingLive) {
          const liveChip = document.createElement('span');
          liveChip.className = 'chip chip-live';
          liveChip.innerHTML = '<span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span><span>กำลังฉาย</span>';
          tl.appendChild(liveChip);
        } else if (!isAct && existingLive) {
          existingLive.remove();
        }
      }

      const btnPlay = card.querySelector('.btn-play-now');
      if (btnPlay) {
        const showAsActiveBtn = isAct && (!isGlobal || Boolean(settings.globalBroadcastAll));
        btnPlay.className = `btn btn-sm btn-play-now ${showAsActiveBtn ? 'btn-primary-soft' : 'btn-primary'}`;
        if (showAsActiveBtn) {
          btnPlay.textContent = isGlobal ? 'กำลังฉายทุกจอ' : 'กำลังฉาย';
          btnPlay.title = isGlobal ? 'คลิกเพื่อเริ่มพร้อมกันใหม่' : '';
        } else {
          btnPlay.innerHTML = `${ICONS.play}<span>${isGlobal ? 'ฉายขึ้นทุกจอ' : 'ฉายตอนนี้'}</span>`;
          btnPlay.title = isGlobal ? 'กดเพื่อให้ทีวีทุกสาขาฉายอันนี้ทันที' : '';
        }
      }
    });
  }

  function renderGlobalBroadcastBar() {
    const isOn = Boolean(settings.globalBroadcastAll);
    if (btnGlobalAllOn) btnGlobalAllOn.classList.toggle('active', isOn);
    if (btnGlobalAllOff) btnGlobalAllOff.classList.toggle('active', !isOn);
    if (btnOverviewAllOn) btnOverviewAllOn.classList.toggle('active', isOn);
    if (btnOverviewAllOff) btnOverviewAllOff.classList.toggle('active', !isOn);
    if (globalBroadcastHint) {
      globalBroadcastHint.textContent = isOn
        ? 'ทุกสาขากำลังฉายของสาขาหลักสกลนครเหมือนกันทั้งหมด'
        : 'แต่ละสาขาฉายตามรายการสื่อของตัวเอง';
    }
  }

  // --- Render Playlist & Inherited Global Box ---
  function renderPlaylist() {
    const g = getCurrentGroup();
    if (!g) return;
    const isGlobal = g.id === 'default';
    const items = g.items || [];
    const effective = getEffectiveItems(g);

    badgeAdsCount.textContent = String(effective.length);

    if (isGlobal) {
      playlistHeading.textContent = 'รายการสื่อโฆษณา';
      if (playlistSubtitle) playlistSubtitle.textContent = '';
      if (btnAddMediaLabel) btnAddMediaLabel.textContent = 'เพิ่มรูป / วิดีโอ';
      branchHeaderTools.classList.add('hidden');
      if (globalOverrideBanner) globalOverrideBanner.classList.add('hidden');
      if (globalBroadcastBar) {
        globalBroadcastBar.classList.remove('hidden');
        renderGlobalBroadcastBar();
      }
    } else {
      playlistHeading.textContent = `รายการสื่อของ "${g.name}"`;
      if (playlistSubtitle) playlistSubtitle.textContent = '';
      if (btnAddMediaLabel) btnAddMediaLabel.textContent = 'เพิ่มรูป / วิดีโอ';
      branchHeaderTools.classList.remove('hidden');
      if (globalBroadcastBar) globalBroadcastBar.classList.add('hidden');
      if (globalOverrideBanner) {
        globalOverrideBanner.classList.toggle('hidden', !settings.globalBroadcastAll);
      }
    }

    // Fast path: if playlist items didn't change structurally, patch active highlight in-place (ZERO video/img reload!)
    const playlistSig = [
      g.id,
      g.name,
      isGlobal ? '1' : '0',
      settings.globalBroadcastAll ? '1' : '0',
      items
        .map(
          (it) =>
            `${it.id}|${it.type}|${it.title || ''}|${it.url || ''}|${it.displayUrl || ''}|${it.durationSec || 10}|${it.enabled !== false ? 1 : 0}|${it.bgTheme || ''}|${it.streamKind || ''}|${it.videoId || ''}|${it.sizeBytes || 0}`
        )
        .join(';')
    ].join('::');

    if (playlistSig === lastPlaylistSig) {
      if (g.activeItemId !== lastPlaylistActiveId) {
        patchPlaylistActiveCards(g.activeItemId, isGlobal);
      }
      return;
    }

    lastPlaylistSig = playlistSig;
    lastPlaylistActiveId = g.activeItemId || null;

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-drop';
      empty.innerHTML = isGlobal
        ? `<div class="empty-icon-wrap">${ICONS.uploadLg}</div><h3>ยังไม่มีสื่อของสาขาหลักสกลนคร</h3><p class="muted small">คลิกหรือลากไฟล์มาวาง</p>`
        : `<div class="empty-icon-wrap">${ICONS.uploadLg}</div><h3>ยังไม่มีสื่อของ "${g.name}"</h3><p class="muted small">คลิกหรือลากไฟล์มาวาง</p>`;
      empty.addEventListener('click', () => quickFileInput.click());
      playlistGrid.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    items.forEach((item, index) => {
      const isActive = g.activeItemId === item.id && item.enabled !== false;
      const card = document.createElement('div');
      card.className = `media-card${isActive ? ' is-active' : ''}${item.enabled === false ? ' is-disabled' : ''}`;
      card.dataset.itemId = item.id;
      card.dataset.enabled = item.enabled === false ? '0' : '1';

      const thumb = document.createElement('div');
      thumb.className = 'media-thumb';
      if (item.type === 'image' && item.url) {
        const img = document.createElement('img');
        img.src = item.url;
        img.alt = item.title || '';
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else if (item.type === 'video' && item.url) {
        const vid = document.createElement('video');
        vid.src = item.url;
        vid.muted = true;
        vid.preload = 'metadata';
        thumb.appendChild(vid);
      } else if (item.type === 'livestream') {
        if (item.streamKind === 'youtube' && item.videoId) {
          const img = document.createElement('img');
          const vidId = encodeURIComponent(item.videoId);
          img.src = `https://img.youtube.com/vi/${vidId}/maxresdefault.jpg`;
          img.onerror = () => {
            if (!img.dataset.fb) {
              img.dataset.fb = '1';
              img.src = `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`;
            }
          };
          img.alt = item.title || 'YouTube Live';
          img.loading = 'lazy';
          thumb.appendChild(img);
        } else {
          const box = document.createElement('div');
          box.className = 'live-card-thumb';
          box.innerHTML = `${ICONS.cameraLg}<span class="live-card-thumb-badge"><span class="onair-dot"></span>${item.streamKind === 'rtsp' ? 'RTSP CAMERA' : (item.streamKind || 'LIVE').toUpperCase()}</span>`;
          const sub = document.createElement('div');
          sub.className = 'live-card-thumb-sub';
          sub.textContent = item.displayUrl || item.url || '';
          box.appendChild(sub);
          thumb.appendChild(box);
        }
      } else if (item.type === 'announcement') {
        thumb.classList.add(`theme-${item.bgTheme || 'ocean'}`);
        const txt = document.createElement('div');
        txt.className = 'media-thumb-text';
        txt.textContent = item.title || 'ป้ายประกาศ';
        thumb.appendChild(txt);
      } else {
        const txt = document.createElement('div');
        txt.className = 'media-thumb-text';
        txt.textContent = `🌐 ${item.title || 'หน้าเว็บ'}`;
        thumb.appendChild(txt);
      }

      const tl = document.createElement('div');
      tl.className = 'badge-tl';
      const numChip = document.createElement('span');
      numChip.className = 'chip';
      numChip.textContent = `#${index + 1}`;
      tl.appendChild(numChip);

      if (isActive) {
        const liveChip = document.createElement('span');
        liveChip.className = 'chip chip-live';
        liveChip.innerHTML = '<span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span><span>กำลังฉาย</span>';
        tl.appendChild(liveChip);
      } else if (item.enabled === false) {
        const offChip = document.createElement('span');
        offChip.className = 'chip';
        offChip.textContent = 'ซ่อนไว้';
        tl.appendChild(offChip);
      }
      thumb.appendChild(tl);

      const tr = document.createElement('div');
      tr.className = 'badge-tr';
      const durBtn = document.createElement('button');
      durBtn.type = 'button';
      durBtn.className = 'chip chip-btn';
      durBtn.innerHTML = `${ICONS.clock}<span>${formatDurationThai(item.durationSec || 10)}</span>`;
      durBtn.title = 'คลิกเพื่อแก้เวลาฉาย';
      durBtn.addEventListener('click', () => openEditItem(item));
      tr.appendChild(durBtn);
      thumb.appendChild(tr);

      card.appendChild(thumb);

      const body = document.createElement('div');
      body.className = 'media-body';

      const titleGroup = document.createElement('div');
      titleGroup.className = 'media-title-group';
      const title = document.createElement('div');
      title.className = 'media-title';
      title.textContent = item.title || '(ไม่มีชื่อ)';
      title.title = item.title || '';
      titleGroup.appendChild(title);

      const metaRow = document.createElement('div');
      metaRow.className = 'media-meta-row';
      const typeTag = document.createElement('span');
      const typeClass =
        item.type === 'video'
          ? 'is-video'
          : item.type === 'image'
            ? 'is-image'
            : item.type === 'livestream'
              ? 'is-livestream'
              : item.type === 'webpage'
                ? 'is-webpage'
                : 'is-announcement';
      typeTag.className = `type-badge ${typeClass}`;
      typeTag.textContent = itemTypeLabel(item.type, item);
      metaRow.appendChild(typeTag);

      const metaLine = document.createElement('span');
      metaLine.className = 'media-meta-line';
      const metaParts = [formatDurationThai(item.durationSec || 10)];
      const sz = formatBytes(item.sizeBytes);
      if (sz) metaParts.push(sz);
      metaLine.textContent = metaParts.join(' • ');
      metaRow.appendChild(metaLine);
      titleGroup.appendChild(metaRow);
      body.appendChild(titleGroup);

      const actions = document.createElement('div');
      actions.className = 'media-actions';

      const btnPlay = document.createElement('button');
      btnPlay.type = 'button';
      const showAsActiveBtn = isActive && (!isGlobal || Boolean(settings.globalBroadcastAll));
      btnPlay.className = `btn btn-sm btn-play-now ${showAsActiveBtn ? 'btn-primary-soft' : 'btn-primary'}`;
      if (showAsActiveBtn) {
        btnPlay.textContent = isGlobal ? 'กำลังฉายทุกจอ' : 'กำลังฉาย';
        if (isGlobal) {
          btnPlay.title = 'คลิกเพื่อเริ่มพร้อมกันใหม่';
        }
      } else {
        btnPlay.innerHTML = `${ICONS.play}<span>${isGlobal ? 'ฉายขึ้นทุกจอ' : 'ฉายตอนนี้'}</span>`;
        if (isGlobal) {
          btnPlay.title = 'กดเพื่อให้ทีวีทุกสาขาฉายอันนี้ทันที';
        }
      }
      btnPlay.disabled = item.enabled === false;
      btnPlay.addEventListener('click', async () => {
        try {
          await api(`/api/admin/groups/${encodeURIComponent(g.id)}/control`, {
            method: 'POST',
            body: JSON.stringify({ action: 'jump', itemId: item.id })
          });
          toast(
            isGlobal
              ? `ส่ง "${item.title}" ออกทุกหน้าจอในทุกสาขาพร้อมกันแล้ว!`
              : `สลับจอของ "${g.name}" ไปฉาย "${item.title}" แล้ว`
          );
        } catch (err) {
          toast(err.message, true);
        }
      });
      actions.appendChild(btnPlay);

      const btnLeft = document.createElement('button');
      btnLeft.type = 'button';
      btnLeft.className = 'icon-btn icon-btn-sm';
      btnLeft.innerHTML = ICONS.left;
      btnLeft.title = 'เลื่อนก่อนหน้า';
      btnLeft.disabled = index === 0;
      btnLeft.addEventListener('click', () => {
        const curG = getCurrentGroup();
        if (curG) moveItem(curG, index, index - 1);
      });
      actions.appendChild(btnLeft);

      const btnRight = document.createElement('button');
      btnRight.type = 'button';
      btnRight.className = 'icon-btn icon-btn-sm';
      btnRight.innerHTML = ICONS.right;
      btnRight.title = 'เลื่อนถัดไป';
      btnRight.disabled = index === items.length - 1;
      btnRight.addEventListener('click', () => {
        const curG = getCurrentGroup();
        if (curG) moveItem(curG, index, index + 1);
      });
      actions.appendChild(btnRight);

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'icon-btn icon-btn-sm';
      btnEdit.innerHTML = ICONS.edit;
      btnEdit.title = 'แก้ไข';
      btnEdit.addEventListener('click', () => {
        const curG = getCurrentGroup();
        const fresh = (curG && curG.items || []).find((x) => x.id === item.id) || item;
        openEditItem(fresh);
      });
      actions.appendChild(btnEdit);

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'icon-btn icon-btn-sm icon-btn-danger';
      btnDel.innerHTML = ICONS.trash;
      btnDel.title = 'ลบ';
      btnDel.addEventListener('click', () => {
        openConfirmModal({
          modalTitle: 'ยืนยันการลบสื่อโฆษณา',
          title: `ลบ "${item.title}" ออกจากคิวโฆษณาใช่หรือไม่?`,
          desc: 'รายการนี้จะถูกลบออกจากคิวและหน้าจอที่กำลังฉายจะอัปเดตทันที',
          confirmText: 'ยืนยันลบ',
          danger: true,
          onConfirm: async () => {
            await api(`/api/admin/groups/${encodeURIComponent(g.id)}/items/${encodeURIComponent(item.id)}`, {
              method: 'DELETE'
            });
            toast('ลบรายการโฆษณาเรียบร้อยแล้ว');
          }
        });
      });
      actions.appendChild(btnDel);

      body.appendChild(actions);
      card.appendChild(body);
      frag.appendChild(card);
    });

    // Quick-Add Upload Slot Card right at the end of the grid (super intuitive!)
    const addTile = document.createElement('button');
    addTile.type = 'button';
    addTile.className = 'add-media-tile';
    addTile.innerHTML = `<span class="add-tile-circle">${ICONS.uploadLg}</span><span class="add-tile-title">เพิ่มรูป หรือ วิดีโอ</span><span class="add-tile-sub">แตะเพื่อเลือกไฟล์ หรือลากมาวางที่นี่</span><span class="add-tile-formats"><span>JPG</span><span>PNG</span><span>MP4</span><span>WEBM</span></span>`;
    addTile.addEventListener('click', () => quickFileInput.click());
    frag.appendChild(addTile);

    playlistGrid.replaceChildren(frag);
  }

  async function setGlobalBroadcastAll(enabled) {
    const next = Boolean(enabled);
    if (Boolean(settings.globalBroadcastAll) === next && !next) return;
    if (btnGlobalAllOn) btnGlobalAllOn.disabled = true;
    if (btnGlobalAllOff) btnGlobalAllOff.disabled = true;
    if (btnExitGlobalOverride) btnExitGlobalOverride.disabled = true;
    try {
      const data = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ globalBroadcastAll: next })
      });
      if (data.settings) settings = data.settings;
      renderAll(false);
      toast(
        next
          ? 'เปิดโหมดฉายโฆษณาหลักออกทุกจอพร้อมกันแล้ว!'
          : 'สลับกลับเป็นโหมดฉายแยกตามแต่ละสาขาแล้ว'
      );
    } catch (err) {
      toast(err.message, true);
    } finally {
      if (btnGlobalAllOn) btnGlobalAllOn.disabled = false;
      if (btnGlobalAllOff) btnGlobalAllOff.disabled = false;
      if (btnExitGlobalOverride) btnExitGlobalOverride.disabled = false;
    }
  }

  if (btnGlobalAllOn) btnGlobalAllOn.addEventListener('click', () => setGlobalBroadcastAll(true));
  if (btnGlobalAllOff) btnGlobalAllOff.addEventListener('click', () => setGlobalBroadcastAll(false));
  if (btnExitGlobalOverride) btnExitGlobalOverride.addEventListener('click', () => setGlobalBroadcastAll(false));

  function openEditItem(item) {
    editingItemType = item.type || '';
    editItemId.value = item.id;
    editItemTitle.value = item.title || '';
    editItemDuration.value = String(item.durationSec || 10);
    editItemDuration.max = '86400';
    editItemEnabled.checked = item.enabled !== false;

    const showUrl = item.type === 'livestream' || item.type === 'webpage';
    if (editItemUrlField && editItemUrl) {
      editItemUrlField.classList.toggle('hidden', !showUrl);
      editItemUrl.required = showUrl;
      editItemUrl.value = showUrl ? (item.sourceUrl || item.url || '') : '';
    }
    if (editItemTranscodeField && editItemTranscode) {
      const isRtsp = item.type === 'livestream' && item.streamKind === 'rtsp';
      editItemTranscodeField.classList.toggle('hidden', !isRtsp);
      editItemTranscode.checked = Boolean(item.transcodeH264);
    }
    openModal('editItemModal');
  }

  async function moveItem(group, fromIdx, toIdx) {
    const ids = group.items.map((it) => it.id);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    try {
      await api(`/api/admin/groups/${encodeURIComponent(group.id)}/reorder`, {
        method: 'POST',
        body: JSON.stringify({ itemIds: ids })
      });
    } catch (err) {
      toast(err.message, true);
    }
  }

  // --- Render Connected Screens ---
  function renderScreens() {
    const onlineCount = screens.filter((s) => s.online).length;
    badgeScreensCount.textContent = `${onlineCount}`;
    screensSummary.textContent = `เลือกสาขาให้ทีวีแต่ละเครื่อง หรือตั้งชื่อทีวีเพื่อให้จำง่ายได้เลย`;

    const screensSig = [
      groups.map((g) => `${g.id}:${g.name}`).join(','),
      screens
        .map(
          (s) =>
            `${s.screenId}|${s.name || ''}|${s.groupId}|${s.online ? 1 : 0}|${s.deviceType || ''}|${s.resolution || ''}|${s.online ? '' : formatAgo(s.lastSeenAt)}`
        )
        .join(';')
    ].join('::');

    if (screensSig === lastScreensSig) return;
    lastScreensSig = screensSig;

    if (screens.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-drop';
      empty.innerHTML =
        `<div class="empty-icon-wrap">${ICONS.tvLg}</div><h3>ยังไม่มีหน้าจอเชื่อมต่อ</h3><p class="muted small">คลิกเพื่อดูลิงก์เชื่อมจอหรือโหลด APK</p>`;
      empty.addEventListener('click', () => openModal('shareModal'));
      screensList.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const scr of screens) {
      const row = document.createElement('div');
      row.className = `screen-card${scr.online ? '' : ' is-offline'}`;

      const info = document.createElement('div');
      info.className = 'screen-info';

      const icon = document.createElement('div');
      icon.className = 'screen-icon';
      icon.innerHTML = deviceIconSvg(scr.deviceType);
      info.appendChild(icon);

      const textWrap = document.createElement('div');
      const nameRow = document.createElement('div');
      nameRow.className = 'screen-name';
      const dot = document.createElement('span');
      dot.className = `dot${scr.online ? ' online' : ''}`;
      nameRow.appendChild(dot);
      const nameSpan = document.createElement('span');
      nameSpan.textContent = scr.name || 'หน้าจอโฆษณา';
      nameRow.appendChild(nameSpan);
      const statePill = document.createElement('span');
      statePill.className = `screen-state-pill ${scr.online ? 'online' : 'offline'}`;
      statePill.textContent = scr.online ? 'ออนไลน์' : 'ออฟไลน์';
      nameRow.appendChild(statePill);

      const meta = document.createElement('div');
      meta.className = 'screen-meta';
      const metaStatus = document.createElement('span');
      metaStatus.textContent = scr.online ? scr.deviceType : `${formatAgo(scr.lastSeenAt)} • ${scr.deviceType}`;
      meta.appendChild(metaStatus);
      if (scr.resolution && scr.resolution !== '-') {
        const resTag = document.createElement('span');
        resTag.className = 'res-tag';
        resTag.textContent = scr.resolution;
        meta.appendChild(resTag);
      }

      textWrap.appendChild(nameRow);
      textWrap.appendChild(meta);
      info.appendChild(textWrap);
      row.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'screen-actions';

      // Always show branch assignment selector with a clear label so staff know what it controls
      const branchWrap = document.createElement('label');
      branchWrap.className = 'screen-branch-wrap';
      const branchLbl = document.createElement('span');
      branchLbl.textContent = 'ฉายของสาขา:';
      branchWrap.appendChild(branchLbl);

      const sel = document.createElement('select');
      sel.title = 'เลือกสาขาให้หน้าจอนี้';
      for (const g of groups) {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = g.id === 'default' ? 'สาขาหลักสกลนคร' : g.name;
        sel.appendChild(opt);
      }
      sel.value = scr.groupId;
      sel.addEventListener('change', async () => {
        try {
          await api(`/api/admin/screens/${encodeURIComponent(scr.screenId)}`, {
            method: 'PUT',
            body: JSON.stringify({ groupId: sel.value })
          });
          const targetName = groups.find((x) => x.id === sel.value)?.name || sel.value;
          toast(`กำหนด "${scr.name}" ไปที่ "${targetName}" แล้ว`);
        } catch (err) {
          toast(err.message, true);
        }
      });
      branchWrap.appendChild(sel);
      actions.appendChild(branchWrap);

      const btnRen = document.createElement('button');
      btnRen.type = 'button';
      btnRen.className = 'btn btn-outline btn-sm';
      btnRen.innerHTML = `${ICONS.edit}<span>เปลี่ยนชื่อ</span>`;
      btnRen.addEventListener('click', () => {
        openRenameModal({
          modalTitle: 'ตั้งชื่อหน้าจอ',
          label: 'ชื่อหน้าจอ (เช่น TV สาขาสยาม, จอหน้าร้าน)',
          initialValue: scr.name || '',
          placeholder: 'กรอกชื่อหน้าจอ',
          onSubmit: async (nextName) => {
            await api(`/api/admin/screens/${encodeURIComponent(scr.screenId)}`, {
              method: 'PUT',
              body: JSON.stringify({ name: nextName })
            });
            toast('บันทึกชื่อหน้าจอแล้ว');
          }
        });
      });
      actions.appendChild(btnRen);

      const btnRef = document.createElement('button');
      btnRef.type = 'button';
      btnRef.className = 'btn btn-outline btn-sm';
      btnRef.innerHTML = `${ICONS.refresh}<span>รีเฟรช</span>`;
      btnRef.disabled = !scr.online;
      btnRef.addEventListener('click', async () => {
        try {
          await api(`/api/admin/screens/${encodeURIComponent(scr.screenId)}/reload`, { method: 'POST' });
          toast(`รีเฟรช "${scr.name}" แล้ว`);
        } catch (err) {
          toast(err.message, true);
        }
      });
      actions.appendChild(btnRef);

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn btn-danger-soft btn-sm';
      btnDel.textContent = 'ลบ';
      btnDel.addEventListener('click', () => {
        openConfirmModal({
          modalTitle: 'ลบหน้าจอออกจากรายการ',
          title: `ลบ "${scr.name}" ออกจากรายการใช่หรือไม่?`,
          desc: 'หากหน้าจอนี้ยังเปิดอยู่ ระบบจะเชื่อมต่อใหม่ให้อัตโนมัติเมื่อหน้าจอรีเฟรช',
          confirmText: 'ยืนยันลบหน้าจอ',
          danger: true,
          onConfirm: async () => {
            await api(`/api/admin/screens/${encodeURIComponent(scr.screenId)}`, { method: 'DELETE' });
            toast('ลบหน้าจอออกจากรายการแล้ว');
          }
        });
      });
      actions.appendChild(btnDel);

      row.appendChild(actions);
      frag.appendChild(row);
    }
    screensList.replaceChildren(frag);
  }

  function getEffectiveTicker(g) {
    if (!g) return { enabled: false, text: '' };
    if (g.tickerEnabled && g.tickerText && g.tickerText.trim()) {
      return { enabled: true, text: g.tickerText.trim() };
    }
    return { enabled: false, text: '' };
  }

  function renderKpiStrip() {
    const onlineTotal = screens.filter((s) => s.online).length;
    if (kpiOnlineVal) kpiOnlineVal.textContent = `${onlineTotal}/${screens.length} จอ`;
    if (headerOnlineDot) headerOnlineDot.classList.toggle('is-online', onlineTotal > 0);
    if (screensHeroOnlineVal) {
      screensHeroOnlineVal.textContent = `${onlineTotal}/${screens.length} จอ`;
    }
  }

  function renderMiniTvOverlay() {
    const g = getCurrentGroup();
    if (!g) return;
    if (npMiniClock) {
      npMiniClock.classList.toggle('hidden', !g.showClock);
      if (g.showClock) updateStudioClock();
    }
    if (npMiniTicker && npMiniTickerText) {
      const effTicker = getEffectiveTicker(g);
      npMiniTicker.classList.toggle('hidden', !effTicker.enabled);
      if (effTicker.enabled) {
        npMiniTickerText.textContent = effTicker.text;
      }
    }
  }

  function renderQuickControls(forceSyncInput = false) {
    const g = getCurrentGroup();
    if (!g) return;

    const soundOn = g.muted === false;
    if (btnQuickAudio && quickAudioIcon && quickAudioLabel) {
      btnQuickAudio.classList.toggle('is-on', soundOn);
      quickAudioIcon.innerHTML = soundOn ? ICONS.volOn : ICONS.volOff;
      quickAudioLabel.textContent = soundOn ? 'เสียง: เปิด' : 'เสียง: ปิด';
    }

    if (btnQuickClock && quickClockLabel) {
      const clockOn = Boolean(g.showClock);
      btnQuickClock.classList.toggle('is-gold-on', clockOn);
      quickClockLabel.textContent = clockOn ? 'นาฬิกา: เปิด' : 'นาฬิกา: ปิด';
    }

    if (quickTickerEnabled && quickTickerText) {
      const isEditing = document.activeElement === quickTickerText;
      if (forceSyncInput || !isEditing) {
        quickTickerEnabled.checked = Boolean(g.tickerEnabled);
        quickTickerText.value = g.tickerText || '';
      }
      quickTickerText.placeholder = 'พิมพ์ข้อความวิ่งด้านล่างทีวี แล้วกดบันทึก...';
    }

    renderMiniTvOverlay();
  }

  function populateSettingsForms() {
    const g = getCurrentGroup();
    if (g) {
      displaySettingsTitle.textContent =
        g.id === 'default'
          ? 'การแสดงผล & ตัววิ่ง (สาขาหลักสกลนคร)'
          : `การแสดงผล & ตัววิ่ง (${g.name})`;
      cfgTickerEnabled.checked = Boolean(g.tickerEnabled);
      cfgTickerText.value = g.tickerText || '';
      cfgTickerSpeed.value = String(g.tickerSpeedSec || 22);
      cfgTickerSpeedVal.textContent = String(g.tickerSpeedSec || 22);
      cfgFitMode.value = g.fitMode || 'contain';
      cfgTransition.value = g.transition || 'fade';
      cfgShowClock.checked = Boolean(g.showClock);
      cfgMuted.checked = g.muted !== false;
    }
    siteTitleEl.textContent = settings.siteTitle || 'ระบบจัดการหน้าจอโฆษณา';
    sysSiteTitle.value = settings.siteTitle || '';
    sysScreenKey.value = settings.screenAccessKey || '';
  }

  function renderAll(updateForms = false) {
    updateWorkspaceContextTitle();
    renderKpiStrip();
    renderBranchBar();
    renderGlobalBroadcastBar();
    renderBranchOverview();
    renderNowPlaying();
    tickProgressBar();
    renderQuickControls(updateForms);
    renderPlaylist();
    renderScreens();
    if (updateForms) populateSettingsForms();
  }

  // --- Reusable Modals: Rename & Confirm ---
  function openRenameModal({ modalTitle, label, initialValue, placeholder, onSubmit }) {
    pendingRenameHandler = onSubmit;
    renameModalTitle.textContent = modalTitle || 'เปลี่ยนชื่อ';
    renameModalLabel.textContent = label || 'ชื่อใหม่';
    renameModalInput.value = initialValue || '';
    renameModalInput.placeholder = placeholder || 'กรอกชื่อใหม่';
    btnSubmitRename.disabled = false;
    btnSubmitRename.textContent = 'บันทึก';
    openModal('renameModal');
    setTimeout(() => {
      renameModalInput.focus();
      renameModalInput.select();
    }, 50);
  }

  renameModalForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nextName = renameModalInput.value.trim();
    if (!nextName || !pendingRenameHandler) return;
    btnSubmitRename.disabled = true;
    btnSubmitRename.textContent = 'กำลังบันทึก...';
    try {
      await pendingRenameHandler(nextName);
      closeModal('renameModal');
    } catch (err) {
      toast(err.message, true);
    } finally {
      btnSubmitRename.disabled = false;
      btnSubmitRename.textContent = 'บันทึก';
    }
  });

  function openConfirmModal({ modalTitle, title, desc, confirmText, danger = true, onConfirm }) {
    pendingConfirmHandler = onConfirm;
    confirmModalTitle.textContent = modalTitle || 'ยืนยันการดำเนินการ';
    confirmTitle.textContent = title || 'ยืนยันการดำเนินการ?';
    confirmDesc.textContent = desc || '';
    confirmNoticeBox.classList.toggle('is-info', !danger);
    btnConfirmAction.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
    btnConfirmAction.dataset.defaultText = confirmText || 'ยืนยัน';
    btnConfirmAction.textContent = confirmText || 'ยืนยัน';
    btnConfirmAction.disabled = false;
    openModal('confirmModal');
  }

  btnConfirmAction.addEventListener('click', async () => {
    if (!pendingConfirmHandler) return;
    btnConfirmAction.disabled = true;
    btnConfirmAction.textContent = 'กำลังดำเนินการ...';
    try {
      await pendingConfirmHandler();
      closeModal('confirmModal');
    } catch (err) {
      toast(err.message, true);
      btnConfirmAction.disabled = false;
      btnConfirmAction.textContent = btnConfirmAction.dataset.defaultText || 'ยืนยัน';
    }
  });

  // --- Branch Modals: Add / Rename / Delete ---
  function openBranchModal() {
    addBranchForm.reset();
    renderBranchManageList();
    openModal('branchModal');
    setTimeout(() => newBranchName.focus(), 50);
  }

  function openRenameBranchModal(group) {
    if (!group || group.id === 'default') return;
    openRenameModal({
      modalTitle: 'เปลี่ยนชื่อสาขา',
      label: 'ชื่อสาขาใหม่',
      initialValue: group.name || '',
      placeholder: 'กรอกชื่อสาขาใหม่',
      onSubmit: async (nextName) => {
        const data = await api(`/api/admin/groups/${encodeURIComponent(group.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ name: nextName })
        });
        if (data.group) {
          const idx = groups.findIndex((x) => x.id === group.id);
          if (idx >= 0) groups[idx] = data.group;
        }
        renderAll(true);
        toast(`เปลี่ยนชื่อสาขาเป็น "${nextName}" แล้ว`);
      }
    });
  }

  function openDeleteBranchModal(group) {
    if (!group || group.id === 'default') return;
    const itemCount = (group.items || []).length;
    const assignedScreens = screens.filter((s) => s.groupId === group.id).length;
    const parts = [];
    if (itemCount > 0) parts.push(`สื่อเฉพาะสาขานี้ ${itemCount} รายการจะถูกลบออก`);
    if (assignedScreens > 0) parts.push(`หน้าจอที่เชื่อมอยู่ ${assignedScreens} จอจะกลับไปฉาย "โฆษณาหลัก" อัตโนมัติ`);
    const desc =
      parts.length > 0
        ? parts.join(' และ ')
        : 'สาขานี้จะถูกลบออกจากระบบทันที (หน้าจอที่เชื่อมอยู่จะกลับไปฉาย "โฆษณาหลัก" อัตโนมัติ)';

    openConfirmModal({
      modalTitle: 'ยืนยันการลบสาขา',
      title: `ต้องการลบสาขา "${group.name}" ใช่หรือไม่?`,
      desc,
      confirmText: 'ยืนยันลบสาขา',
      danger: true,
      onConfirm: async () => {
        const data = await api(`/api/admin/groups/${encodeURIComponent(group.id)}`, { method: 'DELETE' });
        if (Array.isArray(data.groups)) {
          groups = data.groups;
        } else {
          groups = groups.filter((x) => x.id !== group.id);
        }
        if (selectedGroupId === group.id) {
          selectedGroupId = 'default';
          localStorage.setItem('ad_admin_group_id', 'default');
        }
        renderAll(true);
        toast(`ลบสาขา "${group.name}" เรียบร้อยแล้ว`);
      }
    });
  }

  btnQuickAddBranch.addEventListener('click', openBranchModal);

  addBranchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = newBranchName.value.trim();
    if (!name) return;

    btnSubmitNewBranch.disabled = true;
    btnSubmitNewBranch.textContent = 'กำลังสร้าง...';
    try {
      const data = await api('/api/admin/groups', {
        method: 'POST',
        body: JSON.stringify({ name, includeGlobal: true })
      });
      if (data.group) {
        selectedGroupId = data.group.id;
        localStorage.setItem('ad_admin_group_id', selectedGroupId);
        if (!groups.some((x) => x.id === data.group.id)) groups.push(data.group);
        addBranchForm.reset();
        closeModal('branchModal');
        if (activeView !== 'ads') switchView('ads');
        renderAll(true);
        toast(`สร้างสาขา "${data.group.name}" เรียบร้อยแล้ว — อัปโหลดสื่อให้สาขานี้ได้ทันที!`);
      }
    } catch (err) {
      toast(err.message, true);
    } finally {
      btnSubmitNewBranch.disabled = false;
      btnSubmitNewBranch.textContent = 'สร้างสาขา';
    }
  });

  btnRenameThisBranch.addEventListener('click', () => {
    const g = getCurrentGroup();
    if (!g || g.id === 'default') return;
    openRenameBranchModal(g);
  });

  btnDeleteThisBranch.addEventListener('click', () => {
    const g = getCurrentGroup();
    if (!g || g.id === 'default') return;
    openDeleteBranchModal(g);
  });

  // --- Instant Single & Multi-File Upload ---
  function detectDurationSec(file) {
    return new Promise((resolve) => {
      if (!file.type || !file.type.startsWith('video/')) return resolve(10);
      const url = URL.createObjectURL(file);
      const vid = document.createElement('video');
      vid.preload = 'metadata';
      const done = (sec) => {
        URL.revokeObjectURL(url);
        resolve(sec);
      };
      vid.onloadedmetadata = () => {
        done(Number.isFinite(vid.duration) && vid.duration > 1 ? Math.ceil(vid.duration) : 30);
      };
      vid.onerror = () => done(30);
      vid.src = url;
    });
  }

  function uploadOneFile(groupId, file, durationSec, index, total) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', file.name.replace(/\.[^.]+$/, ''));
      formData.append('durationSec', String(durationSec));

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/admin/groups/${encodeURIComponent(groupId)}/items/upload`);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          uploadBannerText.textContent = `กำลังอัปโหลด (${index + 1}/${total}): ${file.name}`;
          uploadBannerPct.textContent = `${pct}%`;
          uploadBannerBar.style.width = `${pct}%`;
        }
      };

      xhr.onload = () => {
        let resp = {};
        try {
          resp = JSON.parse(xhr.responseText);
        } catch (_) {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(resp);
        else reject(new Error(resp.error || `อัปโหลด ${file.name} ไม่สำเร็จ`));
      };
      xhr.onerror = () => reject(new Error(`เชื่อมต่อล้มเหลวระหว่างอัปโหลด ${file.name}`));
      xhr.send(formData);
    });
  }

  async function handleFilesUpload(fileList) {
    const g = getCurrentGroup();
    if (!g || !fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    uploadBanner.classList.remove('hidden');
    btnAddMedia.disabled = true;

    let successCount = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        uploadBannerText.textContent = `กำลังเตรียมไฟล์ (${i + 1}/${files.length}): ${f.name}`;
        uploadBannerPct.textContent = '0%';
        uploadBannerBar.style.width = '0%';
        const dur = await detectDurationSec(f);
        await uploadOneFile(g.id, f, dur, i, files.length);
        successCount += 1;
      } catch (err) {
        toast(err.message, true);
      }
    }

    uploadBanner.classList.add('hidden');
    btnAddMedia.disabled = false;
    quickFileInput.value = '';
    if (successCount > 0) {
      toast(
        g.id === 'default'
          ? `เพิ่มโฆษณาหลัก ${successCount} รายการ (ออกทุกสาขาแล้ว)`
          : `เพิ่มสื่อ ${successCount} รายการให้ "${g.name}" แล้ว`
      );
    }
  }

  btnAddMedia.addEventListener('click', () => quickFileInput.click());
  quickFileInput.addEventListener('change', () => handleFilesUpload(quickFileInput.files));

  playlistDropArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    playlistDropArea.classList.add('dragover');
  });
  playlistDropArea.addEventListener('dragleave', () => {
    playlistDropArea.classList.remove('dragover');
  });
  playlistDropArea.addEventListener('drop', (e) => {
    e.preventDefault();
    playlistDropArea.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesUpload(e.dataTransfer.files);
    }
  });

  // --- Controls ---
  async function sendControl(action) {
    const g = getCurrentGroup();
    if (!g) return false;
    try {
      await api(`/api/admin/groups/${encodeURIComponent(g.id)}/control`, {
        method: 'POST',
        body: JSON.stringify({ action })
      });
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }

  btnPrev.addEventListener('click', async () => {
    const g = getCurrentGroup();
    const ok = await sendControl('prev');
    if (ok && g && g.id === 'default') {
      toast('ย้อนกลับสไลด์โฆษณาหลักออกทุกสาขาพร้อมกันแล้ว');
    }
  });
  btnNext.addEventListener('click', async () => {
    const g = getCurrentGroup();
    const ok = await sendControl('next');
    if (ok && g && g.id === 'default') {
      toast('เปลี่ยนไปสไลด์โฆษณาหลักถัดไปออกทุกสาขาพร้อมกันแล้ว');
    }
  });
  btnPlayPause.addEventListener('click', async () => {
    const g = getCurrentGroup();
    if (!g) return;
    const nextAction = g.mode === 'paused' ? 'play' : 'pause';
    const ok = await sendControl(nextAction);
    if (ok && g.id === 'default') {
      toast(
        nextAction === 'pause'
          ? 'หยุดชั่วคราวทุกหน้าจอที่รับโฆษณาหลักแล้ว'
          : 'สั่งเล่นต่อทุกหน้าจอที่รับโฆษณาหลักแล้ว'
      );
    }
  });
  btnResync.addEventListener('click', async () => {
    const g = getCurrentGroup();
    const ok = await sendControl('resync');
    if (ok) {
      toast(g && g.id === 'default' ? 'ซิงค์ทุกสาขาให้ตรงกันพร้อมกันแล้ว' : 'ซิงค์เวลาทุกจอในสาขานี้แล้ว');
    }
  });

  // --- Quick Broadcast Controls (Audio Toggle + Inline Ticker) ---
  if (btnQuickAudio) {
    btnQuickAudio.addEventListener('click', async () => {
      const g = getCurrentGroup();
      if (!g) return;
      const isGlobal = g.id === 'default';
      const nextMuted = g.muted === false; // if currently unmuted (false), mute it (true); else unmute (false)
      btnQuickAudio.disabled = true;
      try {
        const data = await api(`/api/admin/groups/${encodeURIComponent(g.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ muted: nextMuted })
        });
        if (data.group) {
          const idx = groups.findIndex((x) => x.id === g.id);
          if (idx >= 0) groups[idx] = data.group;
        }
        renderKpiStrip();
        renderQuickControls(false);
        populateSettingsForms();
        toast(
          isGlobal
            ? nextMuted
              ? 'ปิดเสียงวิดีโอทุกสาขาแล้ว'
              : 'เปิดเสียงวิดีโอทุกสาขาแล้ว — ส่งไปยังหน้าจอทันที'
            : nextMuted
              ? 'ปิดเสียงวิดีโอแล้ว'
              : 'เปิดเสียงวิดีโอแล้ว — ส่งไปยังหน้าจอทันที'
        );
      } catch (err) {
        toast(err.message, true);
      } finally {
        btnQuickAudio.disabled = false;
      }
    });
  }

  if (btnQuickClock) {
    btnQuickClock.addEventListener('click', async () => {
      const g = getCurrentGroup();
      if (!g) return;
      const isGlobal = g.id === 'default';
      const nextClock = !g.showClock;
      btnQuickClock.disabled = true;
      try {
        const data = await api(`/api/admin/groups/${encodeURIComponent(g.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ showClock: nextClock })
        });
        if (data.group) {
          const idx = groups.findIndex((x) => x.id === g.id);
          if (idx >= 0) groups[idx] = data.group;
        }
        renderKpiStrip();
        renderQuickControls(false);
        populateSettingsForms();
        toast(
          isGlobal
            ? nextClock
              ? 'เปิดนาฬิกามุมขวาบนทุกสาขาแล้ว'
              : 'ปิดนาฬิกามุมขวาบนทุกสาขาแล้ว'
            : nextClock
              ? 'เปิดนาฬิกามุมขวาบนหน้าจอแล้ว'
              : 'ปิดนาฬิกามุมขวาบนแล้ว'
        );
      } catch (err) {
        toast(err.message, true);
      } finally {
        btnQuickClock.disabled = false;
      }
    });
  }

  if (kpiCardScreens) {
    kpiCardScreens.addEventListener('click', () => switchView('screens'));
  }

  async function saveQuickTicker(enabled, text, successMsg) {
    const g = getCurrentGroup();
    if (!g) return;
    if (btnSaveQuickTicker) btnSaveQuickTicker.disabled = true;
    try {
      const data = await api(`/api/admin/groups/${encodeURIComponent(g.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          tickerEnabled: enabled,
          tickerText: text
        })
      });
      if (data.group) {
        const idx = groups.findIndex((x) => x.id === g.id);
        if (idx >= 0) groups[idx] = data.group;
      }
      renderKpiStrip();
      renderQuickControls(true);
      populateSettingsForms();
      toast(successMsg);
    } catch (err) {
      toast(err.message, true);
      renderQuickControls(true);
    } finally {
      if (btnSaveQuickTicker) btnSaveQuickTicker.disabled = false;
    }
  }

  if (quickTickerEnabled) {
    quickTickerEnabled.addEventListener('change', () => {
      const g = getCurrentGroup();
      const isGlobal = g && g.id === 'default';
      const wantOn = quickTickerEnabled.checked;
      const text = quickTickerText ? quickTickerText.value.trim() : '';
      if (wantOn && !text) {
        if (quickTickerText) quickTickerText.focus();
        toast('กรุณาพิมพ์ข้อความตัววิ่ง แล้วกด "บันทึกตัววิ่ง"');
        return;
      }
      saveQuickTicker(
        wantOn,
        text,
        isGlobal
          ? wantOn
            ? 'เปิดข้อความตัววิ่งทุกสาขาแล้ว'
            : 'ปิดข้อความตัววิ่งทุกสาขาแล้ว'
          : wantOn
            ? 'เปิดข้อความตัววิ่งบนหน้าจอแล้ว'
            : 'ปิดข้อความตัววิ่งแล้ว'
      );
    });
  }

  if (quickTickerForm) {
    quickTickerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const g = getCurrentGroup();
      const isGlobal = g && g.id === 'default';
      const text = quickTickerText ? quickTickerText.value.trim() : '';
      const enabled = text.length > 0;
      if (quickTickerEnabled) quickTickerEnabled.checked = enabled;
      saveQuickTicker(
        enabled,
        text,
        isGlobal
          ? enabled
            ? 'อัปเดตข้อความตัววิ่งทุกสาขาทันทีแล้ว'
            : 'ล้างและปิดข้อความตัววิ่งทุกสาขาแล้ว'
          : enabled
            ? 'อัปเดตข้อความตัววิ่งบนหน้าจอทันทีแล้ว'
            : 'ล้างและปิดข้อความตัววิ่งแล้ว'
      );
    });
  }

  btnReloadAll.addEventListener('click', () => {
    openConfirmModal({
      modalTitle: 'รีเฟรชทุกหน้าจอ',
      title: 'สั่งรีเฟรชหน้าเว็บของทุกจอที่ออนไลน์อยู่ใช่หรือไม่?',
      desc: 'หน้าจอที่เชื่อมต่ออยู่ทั้งหมดจะโหลดหน้าใหม่และซิงค์เวลาให้ตรงกันทันที',
      confirmText: 'รีเฟรชทุกจอ',
      danger: false,
      onConfirm: async () => {
        await api('/api/admin/groups/default/control', {
          method: 'POST',
          body: JSON.stringify({ action: 'reload' })
        });
        toast('ส่งคำสั่งรีเฟรชทุกหน้าจอแล้ว');
      }
    });
  });

  // --- Modal Triggers ---
  function openShareModalForCurrent() {
    const cur = getCurrentGroup();
    if (cur) shareBranchSelect.value = cur.id;
    updateShareModalUrl();
    openModal('shareModal');
  }

  btnOpenShare.addEventListener('click', openShareModalForCurrent);
  btnShareFromScreens.addEventListener('click', openShareModalForCurrent);

  function openSpecialModalOnTab(tabName) {
    const cur = getCurrentGroup();
    const scopeLabel = cur && cur.id !== 'default' ? `ให้ "${cur.name}"` : '(ออกทุกสาขา)';
    specialModalTitle.textContent =
      tabName === 'livestream'
        ? `เพิ่มไลฟ์สด / กล้อง CCTV ${scopeLabel}`
        : `เพิ่มป้ายข้อความ / เว็บ ${scopeLabel}`;
    selectSpecialTab(tabName);
    updateAnnPreview();
    updateLiveUrlPreviewHint();
    openModal('specialModal');
    if (tabName === 'livestream' && liveTitle) {
      setTimeout(() => liveTitle.focus(), 60);
    }
  }

  btnOpenSpecial.addEventListener('click', () => openSpecialModalOnTab('announcement'));
  if (btnOpenLive) {
    btnOpenLive.addEventListener('click', () => openSpecialModalOnTab('livestream'));
  }

  btnOpenSettings.addEventListener('click', () => {
    populateSettingsForms();
    openModal('settingsModal');
  });

  btnCopyUrl.addEventListener('click', async () => {
    const url = screenUrlInput.value;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        screenUrlInput.focus();
        screenUrlInput.select();
        document.execCommand('copy');
      }
      toast('คัดลอกลิงก์แล้ว — นำไปเปิดบนทีวีหรือ iPad ได้เลย!');
    } catch (_) {
      toast('คัดลอกไม่สำเร็จ กรุณากดค้างที่ช่องลิงก์เพื่อคัดลอก', true);
    }
  });

  // --- Special Content Forms ---
  announcementForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const g = getCurrentGroup();
    if (!g) return;
    try {
      await api(`/api/admin/groups/${encodeURIComponent(g.id)}/items/special`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'announcement',
          title: annTitle.value.trim(),
          subtitle: annSubtitle.value.trim(),
          bgTheme: selectedTheme,
          durationSec: Number(annDuration.value) || 12
        })
      });
      announcementForm.reset();
      annDuration.value = '12';
      closeModal('specialModal');
      toast(g.id === 'default' ? 'เพิ่มป้ายข้อความหลักออกทุกสาขาแล้ว' : `เพิ่มป้ายข้อความให้ "${g.name}" แล้ว`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  if (livestreamForm) {
    livestreamForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const g = getCurrentGroup();
      if (!g) return;
      if (btnSubmitLive) {
        btnSubmitLive.disabled = true;
        btnSubmitLive.textContent = 'กำลังเชื่อมต่อและเพิ่มสตรีม...';
      }
      try {
        await api(`/api/admin/groups/${encodeURIComponent(g.id)}/items/special`, {
          method: 'POST',
          body: JSON.stringify({
            type: 'livestream',
            title: liveTitle.value.trim(),
            url: liveUrl.value.trim(),
            transcodeH264: Boolean(liveTranscodeH264 && liveTranscodeH264.checked),
            durationSec: Number(liveDuration.value) || 60
          })
        });
        livestreamForm.reset();
        liveDuration.value = '60';
        updateLiveUrlPreviewHint();
        closeModal('specialModal');
        toast(g.id === 'default' ? 'เพิ่มไลฟ์สด / กล้องออกทุกสาขาแล้ว' : `เพิ่มไลฟ์สด / กล้องให้ "${g.name}" แล้ว`);
      } catch (err) {
        toast(err.message, true);
      } finally {
        if (btnSubmitLive) {
          btnSubmitLive.disabled = false;
          btnSubmitLive.textContent = 'เพิ่มไลฟ์สด / กล้องเข้าคิว';
        }
      }
    });
  }

  webpageForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const g = getCurrentGroup();
    if (!g) return;
    try {
      await api(`/api/admin/groups/${encodeURIComponent(g.id)}/items/special`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'webpage',
          title: webTitle.value.trim(),
          url: webUrl.value.trim(),
          durationSec: Number(webDuration.value) || 20
        })
      });
      webpageForm.reset();
      webDuration.value = '20';
      closeModal('specialModal');
      toast('เพิ่มหน้าเว็บเข้าคิวแล้ว');
    } catch (err) {
      toast(err.message, true);
    }
  });

  // --- Edit Item Form ---
  editItemForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const g = getCurrentGroup();
    if (!g) return;
    try {
      const maxDur = 86400;
      const payload = {
        title: editItemTitle.value.trim(),
        durationSec: Math.max(2, Math.min(maxDur, Math.round(Number(editItemDuration.value) || 10))),
        enabled: editItemEnabled.checked
      };
      if ((editingItemType === 'livestream' || editingItemType === 'webpage') && editItemUrl) {
        payload.url = editItemUrl.value.trim();
      }
      if (editingItemType === 'livestream' && editItemTranscode) {
        payload.transcodeH264 = editItemTranscode.checked;
      }
      await api(`/api/admin/groups/${encodeURIComponent(g.id)}/items/${encodeURIComponent(editItemId.value)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      closeModal('editItemModal');
      toast('บันทึกการแก้ไขแล้ว');
    } catch (err) {
      toast(err.message, true);
    }
  });

  // --- Settings Forms ---
  displaySettingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const g = getCurrentGroup();
    if (!g) return;
    try {
      await api(`/api/admin/groups/${encodeURIComponent(g.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          tickerEnabled: cfgTickerEnabled.checked,
          tickerText: cfgTickerText.value,
          tickerSpeedSec: Number(cfgTickerSpeed.value) || 22,
          fitMode: cfgFitMode.value,
          transition: cfgTransition.value,
          showClock: cfgShowClock.checked,
          muted: cfgMuted.checked
        })
      });
      renderQuickControls(true);
      toast('บันทึกการแสดงผลและส่งไปยังหน้าจอแล้ว');
    } catch (err) {
      toast(err.message, true);
    }
  });

  systemSettingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          siteTitle: sysSiteTitle.value.trim(),
          screenAccessKey: sysScreenKey.value.trim()
        })
      });
      settings = data.settings;
      populateSettingsForms();
      updateShareModalUrl();
      toast('บันทึกการตั้งค่าแล้ว');
    } catch (err) {
      toast(err.message, true);
    }
  });

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = document.getElementById('pwCurrent').value;
    const nw = document.getElementById('pwNew').value;
    const cf = document.getElementById('pwConfirm').value;
    if (nw !== cf) return toast('รหัสผ่านใหม่ไม่ตรงกัน', true);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: cur, newPassword: nw })
      });
      passwordForm.reset();
      toast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว');
    } catch (err) {
      toast(err.message, true);
    }
  });

  async function performLogout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/login?loggedout=1';
  }

  logoutBtn.addEventListener('click', performLogout);

  if (btnTopLogout) {
    btnTopLogout.addEventListener('click', () => {
      openConfirmModal({
        modalTitle: 'ออกจากระบบผู้ดูแล',
        title: 'ต้องการออกจากระบบผู้ดูแลใช่หรือไม่?',
        desc: 'หน้าจอทีวีที่กำลังฉายอยู่จะยังคงทำงานต่อตามปกติ และจะต้องเข้าสู่ระบบใหม่เมื่อกลับมาจัดการคิวโฆษณา',
        confirmText: 'ออกจากระบบ',
        danger: true,
        onConfirm: performLogout
      });
    });
  }

  function generateClientRecoveryKey() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const arr = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < 12; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    let raw = '';
    for (let i = 0; i < 12; i++) raw += alphabet[arr[i] % alphabet.length];
    return `ADS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  }

  if (btnGenRecoveryKey && rkNewKey) {
    btnGenRecoveryKey.addEventListener('click', () => {
      rkNewKey.value = generateClientRecoveryKey();
      rkNewKey.focus();
      rkNewKey.select();
      toast('สุ่มรหัสกู้คืนใหม่แล้ว — อย่าลืมคัดลอกเก็บไว้ก่อนกดบันทึกนะครับ');
    });
  }

  if (btnCopyRecoveryKey && rkNewKey) {
    btnCopyRecoveryKey.addEventListener('click', async () => {
      const val = rkNewKey.value.trim();
      if (!val) return toast('กรุณากรอกหรือกดสุ่มรหัสกู้คืนก่อนคัดลอก', true);
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(val);
        } else {
          rkNewKey.focus();
          rkNewKey.select();
          document.execCommand('copy');
        }
        toast('คัดลอกรหัสกู้คืนเรียบร้อยแล้ว — เก็บไว้ในที่ปลอดภัยนะครับ');
      } catch (_) {
        toast('คัดลอกไม่สำเร็จ กรุณากดคัดลอกด้วยตัวเอง', true);
      }
    });
  }

  if (recoveryKeyForm) {
    recoveryKeyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const curPw = rkCurrentPw.value;
      const newKey = rkNewKey.value.trim();
      if (newKey.length < 6) {
        return toast('รหัสกู้คืนต้องมีอย่างน้อย 6 ตัวอักษร', true);
      }
      if (btnSaveRecoveryKey) btnSaveRecoveryKey.disabled = true;
      try {
        await api('/api/auth/recovery-key', {
          method: 'POST',
          body: JSON.stringify({ currentPassword: curPw, newRecoveryKey: newKey })
        });
        recoveryKeyForm.reset();
        if (recoveryStatusBadge) recoveryStatusBadge.textContent = 'ตั้งค่าเองแล้ว';
        toast('บันทึกรหัสกู้คืนฉุกเฉินใหม่เรียบร้อยแล้ว');
      } catch (err) {
        toast(err.message, true);
      } finally {
        if (btnSaveRecoveryKey) btnSaveRecoveryKey.disabled = false;
      }
    });
  }

  // --- Admin WebSocket ---
  function connectAdminWs() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    adminWs = new WebSocket(`${proto}//${window.location.host}/ws?role=admin`);

    adminWs.onopen = () => {
      wsDot.classList.add('online');
      wsText.textContent = 'พร้อมใช้งาน';
    };

    adminWs.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      if (msg.serverTime) {
        serverClockOffset = msg.serverTime - Date.now();
        updateStudioClock();
      }

      if (msg.type === 'ADMIN_SNAPSHOT') {
        if (msg.settings) settings = msg.settings;
        groups = msg.groups || groups;
        screens = msg.screens || screens;
        renderAll(false);
      } else if (msg.type === 'SETTINGS_UPDATED' && msg.settings) {
        settings = msg.settings;
        renderAll(false);
      } else if (msg.type === 'GROUP_UPDATED' && msg.group) {
        const idx = groups.findIndex((g) => g.id === msg.group.id);
        if (idx >= 0) groups[idx] = msg.group;
        else groups.push(msg.group);
        if (msg.group.id === selectedGroupId || msg.group.id === 'default') {
          renderAll(false);
        } else {
          renderKpiStrip();
          renderBranchBar();
          renderBranchOverview();
        }
      } else if (msg.type === 'GROUPS_LIST' && Array.isArray(msg.groups)) {
        groups = msg.groups;
        if (!groups.some((g) => g.id === selectedGroupId)) {
          selectedGroupId = 'default';
          localStorage.setItem('ad_admin_group_id', 'default');
        }
        renderAll(true);
      } else if (msg.type === 'SCREENS_UPDATED' && Array.isArray(msg.screens)) {
        screens = msg.screens;
        renderKpiStrip();
        renderBranchOverview();
        renderNowPlaying();
        renderScreens();
        const branchModalEl = document.getElementById('branchModal');
        if (branchModalEl && !branchModalEl.classList.contains('hidden')) {
          renderBranchManageList();
        }
      }
    };

    adminWs.onclose = () => {
      wsDot.classList.remove('online');
      wsText.textContent = 'กำลังเชื่อม...';
      setTimeout(connectAdminWs, 2500);
    };

    adminWs.onerror = () => {
      try {
        adminWs.close();
      } catch (_) {}
    };
  }

  async function init() {
    try {
      const data = await api('/api/admin/bootstrap');
      if (data.serverTime) {
        serverClockOffset = data.serverTime - Date.now();
        updateStudioClock();
      }
      settings = data.settings || settings;
      if (data.authDisabled) {
        if (passwordForm) passwordForm.classList.add('hidden');
        if (recoveryKeyForm) recoveryKeyForm.classList.add('hidden');
        if (btnTopLogout) btnTopLogout.classList.add('hidden');
      } else if (data.authInfo && recoveryStatusBadge) {
        recoveryStatusBadge.textContent =
          data.authInfo.recoveryKeySource === 'custom' ? 'ตั้งค่าเองแล้ว' : 'พร้อมใช้งาน';
      }
      groups = data.groups || [];
      screens = data.screens || [];
      renderAll(true);
      connectAdminWs();
    } catch (err) {
      toast(err.message, true);
    }
  }

  init();
})();
