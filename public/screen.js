(() => {
  'use strict';

  const stage = document.getElementById('stage');
  const emptyState = document.getElementById('emptyState');
  const emptyTitle = document.getElementById('emptyTitle');
  const emptySub = document.getElementById('emptySub');
  const clockBadge = document.getElementById('clockBadge');
  const tickerBar = document.getElementById('tickerBar');
  const tickerTrack = document.getElementById('tickerTrack');
  const offlineDot = document.getElementById('offlineDot');
  const audioPrompt = document.getElementById('audioPrompt');

  const hud = document.getElementById('hud');
  const hudStatusDot = document.getElementById('hudStatusDot');
  const hudName = document.getElementById('hudName');
  const hudGroup = document.getElementById('hudGroup');
  const btnAudio = document.getElementById('btnAudio');
  const btnFullscreen = document.getElementById('btnFullscreen');
  const btnRename = document.getElementById('btnRename');
  const btnReload = document.getElementById('btnReload');

  const keyOverlay = document.getElementById('keyOverlay');
  const keyForm = document.getElementById('keyForm');
  const keyInput = document.getElementById('keyInput');
  const keyErr = document.getElementById('keyErr');

  // --- Parse URL & persistent identity ---
  const urlParams = new URLSearchParams(window.location.search);
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  const explicitScreenId = (urlParams.get('screenId') || '').trim().slice(0, 64);
  const explicitSlot = (urlParams.get('slot') || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  const initialGroup =
    urlParams.get('group') ||
    (pathParts[0] === 'screen' && pathParts[1] ? decodeURIComponent(pathParts[1]) : 'default');
  let explicitGroupOnConnect =
    urlParams.has('group') || Boolean(pathParts[0] === 'screen' && pathParts[1]);

  function generateId() {
    if (window.crypto && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'scr-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function getTabToken() {
    try {
      let tok = sessionStorage.getItem('ad_signage_tab_token');
      if (!tok) {
        tok = generateId();
        sessionStorage.setItem('ad_signage_tab_token', tok);
      }
      return tok;
    } catch (_) {
      return generateId();
    }
  }

  const tabToken = getTabToken();
  let claimedSlotNum = explicitSlot ? Number(explicitSlot) || 1 : 1;

  function findLegacyScreenId(groupSlug) {
    try {
      const byGroup = localStorage.getItem(`ad_signage_screen_id_${groupSlug || 'default'}`);
      if (byGroup) return byGroup;
      const byDefault = localStorage.getItem('ad_signage_screen_id_default');
      if (byDefault) return byDefault;
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('ad_signage_screen_id_') && !k.includes('_slot')) {
          const val = localStorage.getItem(k);
          if (val) return val;
        }
      }
    } catch (_) {}
    return null;
  }

  function getOrCreateScreenId(slotNum = 1) {
    if (explicitScreenId) {
      return explicitScreenId;
    }
    const safeSlot = Math.max(1, Math.min(20, Number(slotNum) || 1));
    claimedSlotNum = safeSlot;
    const key = safeSlot === 1 ? 'ad_signage_device_id' : `ad_signage_device_id_slot${safeSlot}`;

    let id = null;
    try {
      id = localStorage.getItem(key);
      // Seamless one-time migration from legacy per-group key so existing TVs keep their name & branch!
      if (!id && safeSlot === 1) {
        const legacy = findLegacyScreenId(initialGroup);
        if (legacy) {
          id = legacy;
          localStorage.setItem(key, id);
        }
      }
    } catch (_) {}

    if (!id) {
      id = generateId();
      try {
        localStorage.setItem(key, id);
      } catch (_) {}
    }
    return id;
  }

  function getStoredAssignedGroup(id) {
    try {
      return localStorage.getItem(`ad_signage_assigned_group_${id}`) || '';
    } catch (_) {
      return '';
    }
  }

  function saveStoredAssignedGroup(id, groupId) {
    if (!id || !groupId) return;
    try {
      localStorage.setItem(`ad_signage_assigned_group_${id}`, groupId);
    } catch (_) {}
  }

  // Real-time sibling-tab detector (prevents false slot-jumping on crash/reboot/sleep-wake)
  let slotChannel = null;
  let siblingConfirmed = false;
  try {
    if (typeof BroadcastChannel === 'function') {
      slotChannel = new BroadcastChannel('ad_signage_player_slots');
      slotChannel.onmessage = (ev) => {
        const data = ev && ev.data;
        if (!data || data.tabToken === tabToken) return;
        if (data.type === 'SLOT_PING' && data.screenId === screenId) {
          slotChannel.postMessage({ type: 'SLOT_PONG', screenId, tabToken });
        } else if (data.type === 'SLOT_PONG' && data.screenId === screenId) {
          siblingConfirmed = true;
        }
      };
    }
  } catch (_) {}

  function isIpadBrowser() {
    const ua = navigator.userAgent || '';
    return /iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }

  function getStoredScreenName(id) {
    try {
      const scoped = localStorage.getItem(`ad_signage_screen_name_${id}`);
      if (scoped) return scoped;
      if (!explicitScreenId && (!explicitSlot || explicitSlot === '1') && claimedSlotNum === 1) {
        return localStorage.getItem('ad_signage_screen_name') || '';
      }
    } catch (_) {}
    return '';
  }

  function saveStoredScreenName(id, value) {
    try {
      localStorage.setItem(`ad_signage_screen_name_${id}`, value);
      if (!explicitScreenId && (!explicitSlot || explicitSlot === '1') && claimedSlotNum === 1) {
        localStorage.setItem('ad_signage_screen_name', value);
      }
    } catch (_) {}
  }

  let screenId = getOrCreateScreenId(claimedSlotNum);
  const autoSlotHint =
    !explicitScreenId && (explicitSlot && explicitSlot !== '1' ? explicitSlot : claimedSlotNum > 1 ? String(claimedSlotNum) : '');
  let screenName =
    urlParams.get('name') ||
    getStoredScreenName(screenId) ||
    (autoSlotHint ? `หน้าจอ #${autoSlotHint}` : '');
  let currentGroupId = explicitGroupOnConnect
    ? initialGroup
    : getStoredAssignedGroup(screenId) || initialGroup;
  let screenKey = urlParams.get('key') || localStorage.getItem('ad_signage_screen_key') || '';

  if (urlParams.get('key')) {
    localStorage.setItem('ad_signage_screen_key', screenKey);
  }
  if (urlParams.get('name')) {
    saveStoredScreenName(screenId, screenName);
  }

  // --- Runtime State ---
  const PLAYER_VERSION = 'v14';
  // 1x1 pure black PNG poster prevents Android WebView from painting its giant default play-button icon
  const BLACK_POSTER =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  let ws = null;
  let wsConnected = false;
  let lastWsActivityAt = Date.now();
  let reconnectDelay = 1200;
  let reconnectTimer = null;
  let timeSyncTimer = null;
  let heartbeatTimer = null;
  let offlineLoopTimer = null;

  const pageStartedAt = Date.now();
  let clockOffsetMs = 0; // serverTime - Date.now()
  let currentGroup = null;
  let renderedSlideKey = null;
  let renderGeneration = 0;
  let activeLayer = null;
  let activeVideo = null;
  let pendingLayer = null;
  let pendingRevealTimer = null;
  let lastVideoTime = -1;
  let videoStuckTicks = 0;
  const warmedVideoUrls = new Set();

  let userAudioOverride = null; // null | 'unmuted' | 'muted'
  let autoplayBlocked = false;
  let wakeLock = null;

  // --- Service Worker Registration ---
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // --- Wake Lock (prevents iPad/PC display sleep when supported) ---
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      }
    } catch (_) {
      // Ignore if unsupported or denied
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      requestWakeLock();
      if (currentGroup) applyGroupState(currentGroup, true);
    }
  });
  requestWakeLock();

  // --- Corner Clock ---
  function updateClock() {
    const d = new Date(Date.now() + clockOffsetMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    clockBadge.textContent = `${hh}:${mm}`;
  }
  updateClock();
  setInterval(updateClock, 5000);

  // --- Auto-hide Cursor & HUD ---
  let hudTimer = null;
  let cursorTimer = null;

  function showHud() {
    hud.classList.remove('hidden');
    document.body.classList.remove('cursor-hidden');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => {
      hud.classList.add('hidden');
    }, 4500);
  }

  function resetCursorHide() {
    document.body.classList.remove('cursor-hidden');
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => {
      if (hud.classList.contains('hidden')) {
        document.body.classList.add('cursor-hidden');
      }
    }, 3000);
  }

  function getEffectiveMuted() {
    if (userAudioOverride === 'unmuted') return false;
    if (userAudioOverride === 'muted') return true;
    return !currentGroup || currentGroup.muted !== false;
  }

  function sendYtCommand(iframe, func, args = []) {
    if (!iframe || !iframe.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch (_) {}
  }

  function hideYtCaptions(iframe) {
    sendYtCommand(iframe, 'setOption', ['captions', 'track', {}]);
    sendYtCommand(iframe, 'setOption', ['cc', 'track', {}]);
    sendYtCommand(iframe, 'unloadModule', ['captions']);
    sendYtCommand(iframe, 'unloadModule', ['cc']);
  }

  function updateAudioButton() {
    const shouldMute = getEffectiveMuted();
    if (activeVideo && !autoplayBlocked) {
      activeVideo.muted = shouldMute;
    }
    if (activeLayer && activeLayer._ytIframe && activeLayer._ytIframe.contentWindow) {
      if (shouldMute) {
        sendYtCommand(activeLayer._ytIframe, 'mute');
      } else if (!autoplayBlocked) {
        activeLayer._ytUnmuteAttemptAt = Date.now();
        sendYtCommand(activeLayer._ytIframe, 'unMute');
        sendYtCommand(activeLayer._ytIframe, 'setVolume', [100]);
      }
    }
    const ytMuted = Boolean(activeLayer && activeLayer._ytIframe && (shouldMute || autoplayBlocked));
    const actuallyMuted = activeVideo ? activeVideo.muted : activeLayer && activeLayer._ytIframe ? ytMuted : shouldMute;
    btnAudio.textContent = actuallyMuted ? '🔇 เปิดเสียง' : '🔊 ปิดเสียง';
    if (audioPrompt) {
      const showPrompt = Boolean(
        autoplayBlocked &&
          !shouldMute &&
          ((activeVideo && activeVideo.muted) || (activeLayer && activeLayer._ytIframe))
      );
      audioPrompt.classList.toggle('hidden', !showPrompt);
    }
  }

  function unlockUnmutedAudio() {
    autoplayBlocked = false;
    userAudioOverride = 'unmuted';
    if (activeVideo) {
      activeVideo.muted = false;
      activeVideo.play().catch(() => {});
    }
    if (activeLayer && activeLayer._ytIframe) {
      activeLayer._ytUnmuteAttemptAt = 0;
      sendYtCommand(activeLayer._ytIframe, 'unMute');
      sendYtCommand(activeLayer._ytIframe, 'setVolume', [100]);
      sendYtCommand(activeLayer._ytIframe, 'playVideo');
    }
    updateAudioButton();
  }

  if (audioPrompt) {
    audioPrompt.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockUnmutedAudio();
    });
  }

  stage.addEventListener('click', () => {
    if (
      autoplayBlocked &&
      !getEffectiveMuted() &&
      ((activeVideo && activeVideo.muted) || (activeLayer && activeLayer._ytIframe))
    ) {
      unlockUnmutedAudio();
    }
    showHud();
  });
  window.addEventListener('mousemove', resetCursorHide, { passive: true });
  resetCursorHide();

  btnAudio.addEventListener('click', (e) => {
    e.stopPropagation();
    const currentlyMuted = activeVideo ? activeVideo.muted : getEffectiveMuted();
    autoplayBlocked = false;
    userAudioOverride = currentlyMuted ? 'unmuted' : 'muted';
    const nextMuted = getEffectiveMuted();
    if (activeVideo) {
      activeVideo.muted = nextMuted;
      if (!nextMuted) {
        activeVideo.play().catch(() => {});
      }
    }
    updateAudioButton();
    showHud();
  });

  btnFullscreen.addEventListener('click', (e) => {
    e.stopPropagation();
    const docEl = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (docEl.requestFullscreen) docEl.requestFullscreen().catch(() => {});
      else if (docEl.webkitRequestFullscreen) docEl.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
    showHud();
  });

  btnRename.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = window.prompt('ตั้งชื่อหน้าจอนี้ (เช่น iPad สาขา 1):', screenName || hudName.textContent);
    if (next && next.trim()) {
      screenName = next.trim().slice(0, 60);
      saveStoredScreenName(screenId, screenName);
      hudName.textContent = screenName;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'SET_SELF_NAME', name: screenName }));
      }
    }
    showHud();
  });

  btnReload.addEventListener('click', (e) => {
    e.stopPropagation();
    window.location.reload();
  });

  // --- Screen Access Key Form ---
  keyForm.addEventListener('submit', (e) => {
    e.preventDefault();
    screenKey = keyInput.value.trim();
    localStorage.setItem('ad_signage_screen_key', screenKey);
    keyErr.classList.add('hidden');
    fetchInitialHttp().then((ok) => {
      if (ok) {
        keyOverlay.classList.add('hidden');
        connectWebSocket();
      }
    });
  });

  // --- Preload Next Media (Image + lightweight Video header warm-up) ---
  function preloadNext(items, currentIndex) {
    if (!items || items.length < 2) return;
    const nextItem = items[(currentIndex + 1) % items.length];
    if (!nextItem || !nextItem.url) return;

    if (nextItem.type === 'image') {
      const img = new Image();
      img.decoding = 'async';
      img.src = nextItem.url;
    } else if (nextItem.type === 'video' && !warmedVideoUrls.has(nextItem.url)) {
      if (warmedVideoUrls.size >= 10) {
        warmedVideoUrls.clear();
      }
      warmedVideoUrls.add(nextItem.url);
      // Warm up first 1MB over HTTP without allocating a second hardware video decoder on Android TV
      fetch(nextItem.url, { headers: { Range: 'bytes=0-1048575' } })
        .then((r) => r.arrayBuffer().catch(() => {}))
        .catch(() => {});
    }
  }

  function appendScreenKey(url) {
    if (!url || !screenKey) return url;
    if (!url.startsWith('/api/live/')) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}key=${encodeURIComponent(screenKey)}`;
  }

  function destroyVideoHls(v) {
    if (v && v._hls) {
      try {
        v._hls.destroy();
      } catch (_) {}
      v._hls = null;
    }
  }

  function attachHlsStream(video, hlsUrl) {
    destroyVideoHls(video);
    if (!hlsUrl || video._disposed) return;

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        lowLatencyMode: true,
        enableWorker: true,
        capLevelToPlayerSize: false,
        capLevelOnFPSDrop: false,
        abrEwmaDefaultEstimate: 12000000,
        backBufferLength: 10,
        maxBufferLength: 16,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 6,
        fragLoadingMaxRetry: 6,
        manifestLoadingMaxRetry: 6
      });
      video._hls = hls;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, (_ev, data) => {
        // Start immediately on crisp HD (up to 1080p) instead of ramping slowly from 360p
        if (data && Array.isArray(data.levels) && data.levels.length > 1) {
          let bestIdx = data.levels.length - 1;
          let bestScore = -1;
          data.levels.forEach((lv, i) => {
            const h = lv.height || 0;
            const br = lv.bitrate || 0;
            if (h > 0 && h <= 1080) {
              const score = h * 1000000 + br;
              if (score > bestScore) {
                bestScore = score;
                bestIdx = i;
              }
            }
          });
          hls.nextLoadLevel = bestIdx;
          hls.loadLevel = bestIdx;
        }
        if (!video._disposed && currentGroup) {
          syncVideoPosition(video, currentGroup, true);
        }
      });
      hls.on(window.Hls.Events.ERROR, (_ev, data) => {
        if (video._disposed || !data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
          setTimeout(() => {
            if (!video._disposed && video._hls === hls) {
              try { hls.startLoad(); } catch (_) {}
            }
          }, 2000);
        } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
          try { hls.recoverMediaError(); } catch (_) {}
        } else {
          destroyVideoHls(video);
          setTimeout(() => {
            if (!video._disposed && (video === activeVideo || (pendingLayer && pendingLayer._video === video))) {
              attachHlsStream(video, hlsUrl);
            }
          }, 3000);
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl;
      video.load();
    } else {
      video.src = hlsUrl;
      video.load();
    }
  }

  function startLiveVideo(video, item, preferHls = false) {
    if (!video || !item || video._disposed) return;
    destroyVideoHls(video);
    const cacheBust = `t=${Date.now()}`;

    if (item.streamKind === 'rtsp') {
      const isNativeHlsOnly =
        !window.Hls || (!window.Hls.isSupported() && Boolean(video.canPlayType('application/vnd.apple.mpegurl')));
      const useHls = preferHls || isNativeHlsOnly || !item.url;
      video._usingHlsFallback = useHls;
      if (useHls && item.hlsUrl) {
        const base = appendScreenKey(item.hlsUrl);
        attachHlsStream(video, `${base}${base.includes('?') ? '&' : '?'}${cacheBust}`);
      } else if (item.url) {
        const base = appendScreenKey(item.url);
        video.src = `${base}${base.includes('?') ? '&' : '?'}${cacheBust}`;
        video.load();
      }
    } else if (item.streamKind === 'hls') {
      video._usingHlsFallback = true;
      attachHlsStream(video, item.url);
    }
  }

  function cleanupLayer(layer) {
    if (!layer) return;
    if (layer._video) {
      const v = layer._video;
      v._disposed = true;
      destroyVideoHls(v);
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch (_) {}
      layer._video = null;
    }
    if (layer._ytTimers) {
      for (const tid of layer._ytTimers) clearTimeout(tid);
      layer._ytTimers = null;
    }
    if (layer._ytInterval) {
      clearInterval(layer._ytInterval);
      layer._ytInterval = null;
    }
    if (layer._iframe) {
      try {
        layer._iframe.src = 'about:blank';
      } catch (_) {}
      layer._iframe = null;
      layer._ytIframe = null;
    }
    if (layer._mjpegImg) {
      try {
        layer._mjpegImg.src = '';
      } catch (_) {}
      layer._mjpegImg = null;
    }
    try {
      layer.remove();
    } catch (_) {}
  }

  // --- Render Slide ---
  function buildSlideLayer(item, group) {
    const layer = document.createElement('div');
    layer.className = 'slide-layer';

    if (item.type === 'image') {
      const img = document.createElement('img');
      img.className = 'media-el';
      img.src = item.url;
      img.alt = item.title || '';
      img.decoding = 'async';
      layer.appendChild(img);
      layer._img = img;
    } else if (item.type === 'video') {
      const video = document.createElement('video');
      video.className = 'media-el';
      video.poster = BLACK_POSTER;
      video.setAttribute('poster', BLACK_POSTER);
      video.controls = false;
      video.disablePictureInPicture = true;
      video.setAttribute('disablepictureinpicture', '');
      video.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
      video.autoplay = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.loop = (group.items && group.items.length === 1);
      video.muted = getEffectiveMuted();
      video._retryCount = 0;
      video._mediaUrl = item.url;
      video.src = item.url;

      video.addEventListener('error', () => {
        if (video._disposed || video !== activeVideo) return;
        if (video._retryCount >= 3) return;
        video._retryCount += 1;
        setTimeout(() => {
          if (video._disposed || video !== activeVideo) return;
          try {
            video.src = video._mediaUrl;
            video.load();
            if (currentGroup) syncVideoPosition(video, currentGroup, true);
          } catch (_) {}
        }, 2000 * video._retryCount);
      });

      layer.appendChild(video);
      const curtain = document.createElement('div');
      curtain.className = 'video-curtain';
      layer.appendChild(curtain);
      layer._video = video;
      layer._curtain = curtain;
    } else if (item.type === 'livestream') {
      const kind = item.streamKind || 'iframe';
      if (kind === 'rtsp' || kind === 'hls') {
        const video = document.createElement('video');
        video.className = 'media-el';
        video.poster = BLACK_POSTER;
        video.setAttribute('poster', BLACK_POSTER);
        video.controls = false;
        video.disablePictureInPicture = true;
        video.setAttribute('disablepictureinpicture', '');
        video.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
        video.autoplay = true;
        video.playsInline = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        video.preload = 'auto';
        video.muted = getEffectiveMuted();
        video._isLive = true;
        video._liveItem = item;
        video._retryCount = 0;
        video._usingHlsFallback = kind === 'hls';

        video.addEventListener('error', () => {
          if (video._disposed) return;
          if (video !== activeVideo && (!pendingLayer || pendingLayer._video !== video)) return;
          video._retryCount += 1;
          const useHlsNext = kind === 'hls' || (kind === 'rtsp' && !video._usingHlsFallback);
          const delayMs = Math.min(8000, 1500 * video._retryCount);
          setTimeout(() => {
            if (video._disposed) return;
            if (video !== activeVideo && (!pendingLayer || pendingLayer._video !== video)) return;
            startLiveVideo(video, item, useHlsNext);
            if (currentGroup) syncVideoPosition(video, currentGroup, true);
          }, delayMs);
        });

        startLiveVideo(video, item, kind === 'hls');

        layer.appendChild(video);
        const curtain = document.createElement('div');
        curtain.className = 'video-curtain';
        const pill = document.createElement('div');
        pill.className = 'live-connecting-pill';
        const dot = document.createElement('span');
        dot.className = 'live-connecting-dot';
        pill.appendChild(dot);
        pill.appendChild(document.createTextNode(kind === 'rtsp' ? 'กำลังเชื่อมต่อกล้องวงจรปิด...' : 'กำลังเชื่อมต่อถ่ายทอดสด...'));
        curtain.appendChild(pill);
        layer.appendChild(curtain);
        layer._video = video;
        layer._curtain = curtain;
      } else if (kind === 'mjpeg') {
        const img = document.createElement('img');
        img.className = 'media-el';
        img.src = item.url;
        img.alt = item.title || 'Live Camera';
        layer.appendChild(img);
        layer._mjpegImg = img;
      } else if (kind === 'youtube') {
        const wrap = document.createElement('div');
        wrap.className = 'live-frame-wrap';
        const iframe = document.createElement('iframe');
        iframe.className = 'web-frame live-frame live-frame-yt';

        // Extract videoId cleanly so both new and previously saved YouTube clips get loop + no-controls + HD params
        let vidId = item.videoId || '';
        if (!vidId && item.url) {
          const m = String(item.url).match(/\/embed\/([A-Za-z0-9_-]{11})/);
          if (m) vidId = m[1];
        }
        const originParam = encodeURIComponent(window.location.origin);
        if (vidId) {
          // Always start muted for guaranteed instant autoplay with zero center Play/Stop icon; unMute cleanly after state=1 if audio is ON
          iframe.src =
            `https://www.youtube.com/embed/${encodeURIComponent(vidId)}` +
            `?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&cc_load_policy=0&rel=0&modestbranding=1&playsinline=1` +
            `&loop=1&playlist=${encodeURIComponent(vidId)}&enablejsapi=1&vq=hd1080&hd=1&origin=${originParam}`;
        } else {
          const sep = item.url.includes('?') ? '&' : '?';
          iframe.src = `${item.url}${sep}autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&cc_load_policy=0&origin=${originParam}&vq=hd1080&hd=1`;
        }

        iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');

        // On Android TV (e.g. 960x540 @ 2x DPR = 1920x1080 physical), give YouTube a full 1080p layout size so ABR picks 1080p HD instead of 480p!
        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
        if (dpr > 1.05 && window.innerWidth <= 1280) {
          iframe.style.width = `${Math.round(dpr * 100)}%`;
          iframe.style.height = `${Math.round(dpr * 100)}%`;
          iframe.style.transform = `scale(${(1 / dpr).toFixed(4)})`;
          iframe.style.transformOrigin = '0 0';
        }

        const curtain = document.createElement('div');
        curtain.className = 'video-curtain';
        const pill = document.createElement('div');
        pill.className = 'live-connecting-pill';
        const dot = document.createElement('span');
        dot.className = 'live-connecting-dot';
        pill.appendChild(dot);
        pill.appendChild(document.createTextNode('กำลังเริ่มเล่นวิดีโอ YouTube...'));
        curtain.appendChild(pill);

        layer._ytTimers = [];
        layer._ytUnmuteTried = false;
        layer._ytUnmuteAttemptAt = 0;
        layer._ytPlaying = false;

        const subscribeYtEvents = () => {
          if (!iframe.contentWindow) return;
          try {
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening' }), '*');
            sendYtCommand(iframe, 'setPlaybackQualityRange', ['hd1080', 'highres']);
            sendYtCommand(iframe, 'setPlaybackQuality', ['hd1080']);
            hideYtCaptions(iframe);
            if (!layer._ytPlaying) {
              sendYtCommand(iframe, 'playVideo');
            }
          } catch (_) {}
        };

        iframe.addEventListener('load', () => {
          subscribeYtEvents();
          layer._ytTimers.push(setTimeout(subscribeYtEvents, 700));
          layer._ytTimers.push(setTimeout(subscribeYtEvents, 1800));
        });

        wrap.appendChild(iframe);
        layer.appendChild(wrap);
        layer.appendChild(curtain);
        layer._iframe = iframe;
        layer._ytIframe = iframe;
        layer._curtain = curtain;
      } else {
        const iframe = document.createElement('iframe');
        iframe.className = 'web-frame live-frame';
        iframe.src = item.url;
        iframe.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        layer.appendChild(iframe);
        layer._iframe = iframe;
      }
    } else if (item.type === 'webpage') {
      const iframe = document.createElement('iframe');
      iframe.className = 'web-frame';
      iframe.src = item.url;
      iframe.setAttribute('allow', 'autoplay; fullscreen');
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      layer.appendChild(iframe);
      layer._iframe = iframe;
    } else {
      // Announcement slide
      const box = document.createElement('div');
      box.className = `announcement-slide theme-${item.bgTheme || 'ocean'}`;
      const h1 = document.createElement('h1');
      h1.textContent = item.title || '';
      box.appendChild(h1);
      if (item.subtitle) {
        const p = document.createElement('p');
        p.textContent = item.subtitle;
        box.appendChild(p);
      }
      layer.appendChild(box);
    }

    return layer;
  }

  function syncVideoPosition(video, group, forceSeek = false) {
    if (!video || !group || video._disposed) return;

    // Live streams (RTSP / HLS) never seek; pausing the slideshow holds the live slide on screen without freezing live video
    if (video._isLive) {
      const wantMuted = getEffectiveMuted();
      if (autoplayBlocked && !wantMuted) {
        video.muted = true;
        if (video.paused) {
          const pMuted = video.play();
          if (pMuted && typeof pMuted.catch === 'function') pMuted.catch(() => {});
        }
        updateAudioButton();
        return;
      }
      video.muted = wantMuted;
      if (!video.paused && !forceSeek) {
        updateAudioButton();
        return;
      }
      const p = video.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          autoplayBlocked = false;
          updateAudioButton();
        }).catch(() => {
          if (!wantMuted) autoplayBlocked = true;
          video.muted = true;
          video.play().catch(() => {});
          updateAudioButton();
        });
      }
      return;
    }

    if (group.mode === 'paused') {
      video.pause();
      return;
    }

    const expectedSec = Math.max(0, (Date.now() + clockOffsetMs - (group.itemStartedAt || Date.now())) / 1000);
    const driftTolerance = forceSeek ? 0.6 : 1.6;

    const applySeekAndPlay = () => {
      if (video._disposed) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      const targetSec = dur ? expectedSec % dur : expectedSec;
      if (dur && targetSec < dur - 0.4 && Math.abs(video.currentTime - targetSec) > driftTolerance) {
        try {
          video.currentTime = targetSec;
        } catch (_) {}
      }
      const wantMuted = getEffectiveMuted();
      if (autoplayBlocked && !wantMuted) {
        video.muted = true;
        if (video.paused) {
          const pMuted = video.play();
          if (pMuted && typeof pMuted.catch === 'function') pMuted.catch(() => {});
        }
        updateAudioButton();
        return;
      }
      video.muted = wantMuted;
      if (!video.paused && !forceSeek) {
        updateAudioButton();
        return;
      }
      const p = video.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          autoplayBlocked = false;
          updateAudioButton();
        }).catch(() => {
          // Fallback to muted if browser rejected unmuted autoplay (Chrome/Edge/Safari policy)
          if (!wantMuted) {
            autoplayBlocked = true;
          }
          video.muted = true;
          video.play().catch(() => {});
          updateAudioButton();
        });
      }
    };

    if (video.readyState >= 1) {
      applySeekAndPlay();
    } else {
      video.addEventListener('loadedmetadata', applySeekAndPlay, { once: true });
    }
  }

  function applyGroupState(group, forceResync = false) {
    if (!group) return;
    const prevMuted = currentGroup ? currentGroup.muted : undefined;
    const groupChanged = Boolean(currentGroup && group.id && currentGroup.id !== group.id);
    if (groupChanged) {
      forceResync = true;
      renderedSlideKey = null;
    }
    currentGroup = group;
    currentGroupId = group.id || currentGroupId;
    saveStoredAssignedGroup(screenId, currentGroupId);
    hudGroup.textContent = group.name || group.id;

    // Cache latest playlist per-screen for offline resilience & instant reboot into right branch
    try {
      localStorage.setItem(`ad_signage_cache_scr_${screenId}`, JSON.stringify(group));
    } catch (_) {}

    // Stage display options
    if (prevMuted !== undefined && prevMuted !== group.muted) {
      userAudioOverride = null;
      autoplayBlocked = false;
    }
    stage.classList.toggle('fit-cover', group.fitMode === 'cover');
    stage.classList.toggle('fit-contain', group.fitMode !== 'cover');
    stage.classList.toggle('no-transition', group.transition === 'none');

    // Clock
    clockBadge.classList.toggle('hidden', !group.showClock);

    // Ticker
    if (group.tickerEnabled && group.tickerText && group.tickerText.trim()) {
      tickerBar.classList.remove('hidden');
      const speed = `${group.tickerSpeedSec || 22}s`;
      tickerTrack.style.setProperty('--ticker-speed', speed);
      if (tickerTrack.textContent !== group.tickerText) {
        tickerTrack.textContent = group.tickerText;
      }
    } else {
      tickerBar.classList.add('hidden');
    }

    const items = Array.isArray(group.items) ? group.items : [];
    if (items.length === 0) {
      renderGeneration += 1;
      clearTimeout(pendingRevealTimer);
      pendingRevealTimer = null;
      cleanupLayer(pendingLayer);
      pendingLayer = null;
      cleanupLayer(activeLayer);
      activeLayer = null;
      activeVideo = null;
      renderedSlideKey = null;
      emptyState.classList.remove('hidden');
      emptyTitle.textContent = 'ยังไม่มีสื่อโฆษณาในกลุ่มนี้';
      emptySub.textContent = `กลุ่ม "${group.name || group.id}" — กรุณาอัปโหลดรูปภาพหรือวิดีโอจากหน้า Admin`;
      return;
    }

    emptyState.classList.add('hidden');
    const idx = ((group.currentIndex || 0) % items.length + items.length) % items.length;
    const item = items[idx];
    preloadNext(items, idx);

    // Unique slide render key (changes when item changes or text/url/theme/stream config changes)
    const slideKey = `${item.id}|${item.url || ''}|${item.streamKind || ''}|${item.transcodeH264 ? '1' : '0'}|${item.title || ''}|${item.subtitle || ''}|${item.bgTheme || ''}`;

    if (slideKey !== renderedSlideKey) {
      renderedSlideKey = slideKey;
      renderGeneration += 1;
      const myGen = renderGeneration;

      // Abort any previous slide that hadn't finished preparing yet
      clearTimeout(pendingRevealTimer);
      pendingRevealTimer = null;
      if (pendingLayer) {
        cleanupLayer(pendingLayer);
        pendingLayer = null;
      }

      const newLayer = buildSlideLayer(item, group);
      pendingLayer = newLayer;
      stage.appendChild(newLayer);

      let revealed = false;
      const revealNewLayer = () => {
        if (revealed || myGen !== renderGeneration) return;
        revealed = true;
        clearTimeout(pendingRevealTimer);
        pendingRevealTimer = null;

        const prevLayer = activeLayer;
        pendingLayer = null;
        activeLayer = newLayer;
        activeVideo = newLayer._video || null;
        lastVideoTime = -1;
        videoStuckTicks = 0;

        // Force layout before smooth fade-in
        void newLayer.offsetWidth;
        newLayer.classList.add('active');

        if (prevLayer && prevLayer !== newLayer) {
          if (prevLayer._video) {
            try {
              prevLayer._video.muted = true;
              prevLayer._video.pause();
            } catch (_) {}
          }
          prevLayer.classList.remove('active');
          prevLayer.classList.add('leaving');
          const removeDelay = group.transition === 'none' ? 40 : 520;
          setTimeout(() => {
            cleanupLayer(prevLayer);
          }, removeDelay);
        }

        updateAudioButton();
      };

      if (newLayer._video) {
        const vid = newLayer._video;
        const curtain = newLayer._curtain;
        let framePainted = false;

        const liftCurtainAndReveal = () => {
          if (framePainted || vid._disposed) return;
          framePainted = true;
          if (curtain) {
            curtain.classList.add('lifted');
            setTimeout(() => {
              try { curtain.remove(); } catch (_) {}
            }, 220);
          }
          revealNewLayer();
        };

        // Start loading & syncing invisibly behind the current slide (and behind the black curtain!)
        syncVideoPosition(vid, group, true);

        if (group.mode === 'paused' && !vid._isLive) {
          const onPausedReady = () => {
            if (vid.readyState >= 2 && vid.videoWidth > 0) {
              requestAnimationFrame(() => requestAnimationFrame(liftCurtainAndReveal));
            }
          };
          vid.addEventListener('loadeddata', onPausedReady, { once: true });
          vid.addEventListener('seeked', onPausedReady, { once: true });
        } else if (typeof vid.requestVideoFrameCallback === 'function') {
          // Wait until 2 real decoded frames have actually reached the GPU compositor (100% eliminates Android WebView play poster!)
          vid.requestVideoFrameCallback(() => {
            if (vid._disposed) return;
            vid.requestVideoFrameCallback(() => {
              if (vid._disposed) return;
              liftCurtainAndReveal();
            });
          });
          // Secondary safeguard only if requestVideoFrameCallback is stalled after genuine playback begins
          vid.addEventListener('timeupdate', function onTu() {
            if (vid._disposed || framePainted) {
              vid.removeEventListener('timeupdate', onTu);
              return;
            }
            if (!vid.seeking && !vid.paused && vid.readyState >= 3 && vid.videoWidth > 0) {
              vid.removeEventListener('timeupdate', onTu);
              setTimeout(() => {
                if (!vid._disposed && !framePainted) liftCurtainAndReveal();
              }, 140);
            }
          });
        } else {
          // Fallback for browsers without requestVideoFrameCallback
          vid.addEventListener('timeupdate', function onTu() {
            if (vid._disposed) {
              vid.removeEventListener('timeupdate', onTu);
              return;
            }
            if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.currentTime > 0.08) {
              vid.removeEventListener('timeupdate', onTu);
              requestAnimationFrame(() => requestAnimationFrame(liftCurtainAndReveal));
            }
          });
        }

        // Safety timeout: if a video takes unusually long, transition to black curtain (NEVER showing the white play poster!)
        pendingRevealTimer = setTimeout(revealNewLayer, 6500);
      } else if (newLayer._ytIframe) {
        const curtain = newLayer._curtain;
        let ytLifted = false;
        const liftYtCurtain = () => {
          if (ytLifted) return;
          ytLifted = true;
          if (curtain) {
            curtain.classList.add('lifted');
            setTimeout(() => {
              try { curtain.remove(); } catch (_) {}
            }, 240);
          }
          revealNewLayer();
        };
        newLayer._liftYtCurtain = liftYtCurtain;
        // Reveal slide immediately (behind black curtain) so YouTube starts buffering in an active visible viewport
        requestAnimationFrame(revealNewLayer);
        // Safety lift if YouTube postMessage is slow or blocked
        newLayer._ytTimers.push(setTimeout(liftYtCurtain, 2800));
      } else if (newLayer._img) {
        const img = newLayer._img;
        if (img.complete && img.naturalWidth > 0) {
          requestAnimationFrame(revealNewLayer);
        } else {
          if (typeof img.decode === 'function') {
            img.decode().then(revealNewLayer).catch(revealNewLayer);
          } else {
            img.addEventListener('load', revealNewLayer, { once: true });
            img.addEventListener('error', revealNewLayer, { once: true });
          }
          pendingRevealTimer = setTimeout(revealNewLayer, 1500);
        }
      } else {
        requestAnimationFrame(revealNewLayer);
      }
    } else if (activeVideo) {
      // Same video playing: update play/pause or resync drift smoothly
      if (!activeVideo._isLive) activeVideo.loop = items.length === 1;
      syncVideoPosition(activeVideo, group, forceResync);
    } else if (pendingLayer && pendingLayer._video) {
      if (!pendingLayer._video._isLive) pendingLayer._video.loop = items.length === 1;
      syncVideoPosition(pendingLayer._video, group, forceResync);
    }

    updateAudioButton();
  }

  // --- YouTube IFrame State Listener (prevents center Pause/Stop icon & handles unmute/loop cleanly) ---
  window.addEventListener('message', (event) => {
    if (!event.origin || !/youtube\.com$|youtube-nocookie\.com$/i.test(event.origin)) return;
    let payload;
    try {
      payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    } catch (_) {
      return;
    }
    if (!payload || typeof payload !== 'object') return;

    const targetLayer =
      activeLayer && activeLayer._ytIframe && activeLayer._ytIframe.contentWindow === event.source
        ? activeLayer
        : pendingLayer && pendingLayer._ytIframe && pendingLayer._ytIframe.contentWindow === event.source
          ? pendingLayer
          : null;
    if (!targetLayer || !targetLayer._ytIframe) return;

    if (payload.event === 'onApiChange') {
      hideYtCaptions(targetLayer._ytIframe);
      return;
    }

    const ytState =
      payload.event === 'onStateChange'
        ? payload.info
        : payload.event === 'infoDelivery' && payload.info && typeof payload.info.playerState === 'number'
          ? payload.info.playerState
          : null;

    if (ytState === null) return;

    if (ytState === 1) {
      // Playing cleanly! Disable any auto-enabled YouTube captions & lift black curtain
      targetLayer._ytPlaying = true;
      hideYtCaptions(targetLayer._ytIframe);
      if (targetLayer._ytTimers) {
        targetLayer._ytTimers.push(setTimeout(() => hideYtCaptions(targetLayer._ytIframe), 900));
      }
      if (typeof targetLayer._liftYtCurtain === 'function') {
        setTimeout(() => {
          if (targetLayer._liftYtCurtain) targetLayer._liftYtCurtain();
        }, 250);
      }
      if (!targetLayer._ytUnmuteTried) {
        targetLayer._ytUnmuteTried = true;
        if (!getEffectiveMuted() && !autoplayBlocked) {
          targetLayer._ytUnmuteAttemptAt = Date.now();
          sendYtCommand(targetLayer._ytIframe, 'unMute');
          sendYtCommand(targetLayer._ytIframe, 'setVolume', [100]);
        }
      }
      updateAudioButton();
    } else if (ytState === 2) {
      // Paused! Check if browser blocked unMute right after we requested sound
      if (targetLayer._ytUnmuteAttemptAt && Date.now() - targetLayer._ytUnmuteAttemptAt < 1800) {
        targetLayer._ytUnmuteAttemptAt = 0;
        autoplayBlocked = true;
        sendYtCommand(targetLayer._ytIframe, 'mute');
        sendYtCommand(targetLayer._ytIframe, 'playVideo');
        updateAudioButton();
      } else {
        // Auto-resume so YouTube never sits stuck with a center Pause/Stop button
        sendYtCommand(targetLayer._ytIframe, 'playVideo');
      }
    } else if (ytState === 0 || ytState === 5 || ytState === -1) {
      // Ended / Cued / Unstarted -> auto-play immediately to loop cleanly with no center button
      sendYtCommand(targetLayer._ytIframe, 'playVideo');
    }
  });

  // --- Video Playback Stall/Error Watchdog (24/7 Stability) ---
  setInterval(() => {
    if (!activeVideo || activeVideo._disposed || !currentGroup) return;
    if (currentGroup.mode !== 'playing' && !activeVideo._isLive) {
      videoStuckTicks = 0;
      return;
    }
    if (activeVideo.ended) return;

    const curT = activeVideo.currentTime;
    if (activeVideo.error || (activeVideo.paused && activeVideo.readyState >= 2)) {
      if (activeVideo._isLive && activeVideo.error && activeVideo._liveItem) {
        const nextUseHls = activeVideo._liveItem.streamKind === 'hls' || !activeVideo._usingHlsFallback;
        startLiveVideo(activeVideo, activeVideo._liveItem, nextUseHls);
      }
      syncVideoPosition(activeVideo, currentGroup, true);
      videoStuckTicks = 0;
      return;
    }

    if (lastVideoTime >= 0 && Math.abs(curT - lastVideoTime) < 0.05) {
      videoStuckTicks += 1;
      if (videoStuckTicks >= 3) {
        videoStuckTicks = 0;
        try {
          if (activeVideo._isLive && activeVideo._liveItem) {
            const nextUseHls = activeVideo._liveItem.streamKind === 'hls' || !activeVideo._usingHlsFallback;
            startLiveVideo(activeVideo, activeVideo._liveItem, nextUseHls);
          } else if (activeVideo.readyState < 2 && activeVideo._mediaUrl) {
            activeVideo.src = activeVideo._mediaUrl;
            activeVideo.load();
          }
          syncVideoPosition(activeVideo, currentGroup, true);
        } catch (_) {}
      }
    } else {
      videoStuckTicks = 0;
    }
    lastVideoTime = curT;
  }, 3000);

  // --- Gentle Daily 04:00 AM Memory Cleanup (keeps 24/7 Android TV RAM fresh) ---
  const dailyReloadMinute = Array.from(screenId).reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 5;
  setInterval(() => {
    if (!wsConnected) return;
    if (Date.now() - pageStartedAt < 6 * 60 * 60 * 1000) return; // only after 6+ hours uptime
    const now = new Date(Date.now() + clockOffsetMs);
    if (now.getHours() === 4 && now.getMinutes() === dailyReloadMinute) {
      window.location.reload();
    }
  }, 60000);

  // --- Offline Local Fallback Loop ---
  function startOfflineLoop() {
    if (offlineLoopTimer) return;
    offlineLoopTimer = setInterval(() => {
      if (wsConnected || !currentGroup) return;
      if (currentGroup.mode !== 'playing') return;
      const items = currentGroup.items || [];
      if (items.length <= 1) return;

      const idx = currentGroup.currentIndex % items.length;
      const cur = items[idx];
      const durMs = Math.max(2, Number(cur.durationSec) || 10) * 1000;
      const elapsed = Date.now() + clockOffsetMs - (currentGroup.itemStartedAt || Date.now());
      if (elapsed >= durMs) {
        currentGroup.currentIndex = (idx + 1) % items.length;
        currentGroup.itemStartedAt = Date.now() + clockOffsetMs;
        applyGroupState(currentGroup, true);
      }
    }, 1000);
  }

  function stopOfflineLoop() {
    if (offlineLoopTimer) {
      clearInterval(offlineLoopTimer);
      offlineLoopTimer = null;
    }
  }

  // --- Load Cached Group Immediately (fast startup into exact last assigned branch) ---
  try {
    const cachedRaw =
      localStorage.getItem(`ad_signage_cache_scr_${screenId}`) ||
      localStorage.getItem(`ad_signage_cache_${currentGroupId}`);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
        applyGroupState(cached, true);
      }
    }
  } catch (_) {}

  // --- HTTP Bootstrap & Polling Fallback ---
  async function fetchInitialHttp() {
    try {
      const q = new URLSearchParams();
      if (screenKey) q.set('key', screenKey);
      if (screenId) q.set('screenId', screenId);
      if (explicitGroupOnConnect) q.set('explicitGroup', '1');
      const qs = q.toString() ? `?${q.toString()}` : '';
      const res = await fetch(`/api/public/group/${encodeURIComponent(currentGroupId)}${qs}`, {
        cache: 'no-store'
      });
      if (res.status === 403) {
        keyOverlay.classList.remove('hidden');
        keyErr.textContent = 'รหัสเชื่อมต่อหน้าจอไม่ถูกต้อง กรุณาลองใหม่';
        keyErr.classList.remove('hidden');
        return false;
      }
      if (!res.ok) return false;
      const data = await res.json();
      if (data.serverTime) {
        clockOffsetMs = data.serverTime - Date.now();
      }
      if (data.screen) {
        if (data.screen.name) {
          screenName = data.screen.name;
          hudName.textContent = screenName;
          saveStoredScreenName(screenId, screenName);
        }
        if (data.screen.groupId) {
          currentGroupId = data.screen.groupId;
          saveStoredAssignedGroup(screenId, currentGroupId);
        }
      }
      if (data.group) {
        applyGroupState(data.group, true);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // --- WebSocket Connection & Clock Sync ---
  function sendTimeSync() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'TIME_SYNC', clientTime: Date.now() }));
    }
  }

  function getPhysicalResolution() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.round((window.screen.width || window.innerWidth || 1920) * dpr);
    const h = Math.round((window.screen.height || window.innerHeight || 1080) * dpr);
    return `${w}x${h}`;
  }

  function sendHeartbeat() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const activeItem =
        currentGroup && currentGroup.items && currentGroup.items[currentGroup.currentIndex];
      ws.send(
        JSON.stringify({
          type: 'HEARTBEAT',
          resolution: getPhysicalResolution(),
          currentItemId: activeItem ? activeItem.id : null,
          deviceHint: isIpadBrowser() ? 'iPad' : ''
        })
      );
    }
  }

  function setOnlineUI(online) {
    wsConnected = online;
    offlineDot.classList.toggle('hidden', online);
    hudStatusDot.classList.toggle('offline', !online);
    if (online) {
      stopOfflineLoop();
    } else {
      startOfflineLoop();
    }
  }

  function connectWebSocket() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({
      role: 'screen',
      screenId,
      group: currentGroupId,
      res: getPhysicalResolution()
    });
    if (explicitGroupOnConnect) params.set('explicitGroup', '1');
    if (screenName) params.set('name', screenName);
    if (screenKey) params.set('key', screenKey);

    const wsUrl = `${proto}//${window.location.host}/ws?${params.toString()}`;

    if (ws) {
      const prevWs = ws;
      ws = null;
      try {
        prevWs.close();
      } catch (_) {}
    }

    let thisWs;
    try {
      thisWs = new WebSocket(wsUrl);
      ws = thisWs;
    } catch (_) {
      scheduleReconnect();
      return;
    }

    thisWs.onopen = () => {
      if (thisWs !== ws) return;
      reconnectDelay = 1200;
      lastWsActivityAt = Date.now();
      setOnlineUI(true);
      sendTimeSync();
      sendHeartbeat();

      clearInterval(timeSyncTimer);
      clearInterval(heartbeatTimer);
      timeSyncTimer = setInterval(sendTimeSync, 30000);
      heartbeatTimer = setInterval(sendHeartbeat, 12000);
    };

    thisWs.onmessage = (event) => {
      if (thisWs !== ws) return;
      lastWsActivityAt = Date.now();
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch (_) {
        return;
      }

      if (msg.type === 'HEARTBEAT_ACK') {
        if (msg.serverTime) {
          clockOffsetMs = msg.serverTime - Date.now();
        }
        return;
      }

      if (msg.type === 'TIME_SYNC_ACK') {
        const now = Date.now();
        const rtt = Math.max(0, now - msg.clientTime);
        const estimatedServerNow = msg.serverTime + rtt / 2;
        clockOffsetMs = estimatedServerNow - now;
        return;
      }

      if (msg.type === 'WELCOME') {
        if (msg.playerVersion && msg.playerVersion !== PLAYER_VERSION) {
          const reloadGuardKey = `ad_signage_ver_${msg.playerVersion}`;
          try {
            if (!sessionStorage.getItem(reloadGuardKey)) {
              sessionStorage.setItem(reloadGuardKey, '1');
              window.location.reload();
              return;
            }
          } catch (_) {
            window.location.reload();
            return;
          }
        }
        if (msg.serverTime) {
          clockOffsetMs = msg.serverTime - Date.now();
        }
        if (msg.screen) {
          screenName = msg.screen.name || screenName;
          currentGroupId = msg.screen.groupId || currentGroupId;
          explicitGroupOnConnect = false;
          hudName.textContent = screenName || 'หน้าจอโฆษณา';
          saveStoredScreenName(screenId, screenName);
          saveStoredAssignedGroup(screenId, currentGroupId);
        }
        if (msg.group) {
          applyGroupState(msg.group, true);
        }
        return;
      }

      if (msg.type === 'STATE') {
        if (msg.serverTime) {
          clockOffsetMs = msg.serverTime - Date.now();
        }
        if (msg.group) {
          applyGroupState(msg.group, Boolean(msg.forceResync));
        }
        return;
      }

      if (msg.type === 'SCREEN_META') {
        if (msg.name) {
          screenName = msg.name;
          hudName.textContent = msg.name;
          saveStoredScreenName(screenId, msg.name);
        }
        if (msg.groupId) {
          currentGroupId = msg.groupId;
          explicitGroupOnConnect = false;
          saveStoredAssignedGroup(screenId, msg.groupId);
          try {
            const u = new URL(window.location.href);
            if (u.searchParams.has('group')) {
              if (msg.groupId === 'default') u.searchParams.delete('group');
              else u.searchParams.set('group', msg.groupId);
              window.history.replaceState(null, '', u.toString());
            }
          } catch (_) {}
        }
        return;
      }

      if (msg.type === 'RELOAD') {
        window.location.reload();
      }
    };

    thisWs.onclose = (ev) => {
      if (thisWs !== ws) return;
      clearInterval(timeSyncTimer);
      clearInterval(heartbeatTimer);
      setOnlineUI(false);
      // 4000 = replaced by newer connection; ONLY bump slot if a live sibling tab actually confirms via BroadcastChannel!
      if (ev.code === 4000 && !explicitScreenId && !explicitSlot && slotChannel) {
        siblingConfirmed = false;
        try {
          slotChannel.postMessage({ type: 'SLOT_PING', screenId, tabToken });
        } catch (_) {}
        setTimeout(() => {
          if (siblingConfirmed) {
            const nextSlot = Math.min(20, (claimedSlotNum || 1) + 1);
            screenId = getOrCreateScreenId(nextSlot);
            screenName = getStoredScreenName(screenId) || `หน้าจอ #${claimedSlotNum}`;
            currentGroupId = getStoredAssignedGroup(screenId) || currentGroupId;
          }
          scheduleReconnect();
        }, 160);
        return;
      }
      if (ev.code === 1006 && !currentGroup) {
        fetchInitialHttp();
      }
      scheduleReconnect();
    };

    thisWs.onerror = () => {
      if (thisWs !== ws) return;
      try {
        thisWs.close();
      } catch (_) {}
    };
  }

  // Reconnect immediately when TV/iPad wakes from sleep or Wi-Fi returns
  window.addEventListener('online', () => {
    if (!wsConnected) {
      reconnectDelay = 1000;
      connectWebSocket();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !wsConnected) {
      reconnectDelay = 1000;
      connectWebSocket();
    }
  });

  function scheduleReconnect() {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectWebSocket();
    }, reconnectDelay);
    reconnectDelay = Math.min(10000, Math.round(reconnectDelay * 1.5));
  }

  // Detect silent half-open Wi-Fi drops on Android TV where ws.onclose never fires
  setInterval(() => {
    if (ws && wsConnected && Date.now() - lastWsActivityAt > 45000) {
      try {
        ws.close();
      } catch (_) {}
    }
  }, 15000);

  // Boot!
  fetchInitialHttp().then((ok) => {
    if (ok || keyOverlay.classList.contains('hidden')) {
      connectWebSocket();
    }
  });
})();
