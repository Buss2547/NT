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
  let claimedSlotNum = null;
  let slotLockTimer = null;

  function claimAutoSlot(groupSlug, minSlot = 1) {
    const slug = groupSlug || 'default';
    const now = Date.now();
    for (let slot = minSlot; slot <= 20; slot += 1) {
      const lockKey = `ad_signage_slot_lock_${slug}_${slot}`;
      let taken = false;
      try {
        const raw = localStorage.getItem(lockKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.token !== tabToken && now - Number(parsed.ts || 0) < 6000) {
            taken = true;
          }
        }
      } catch (_) {}
      if (!taken) {
        try {
          localStorage.setItem(lockKey, JSON.stringify({ token: tabToken, ts: now }));
        } catch (_) {}
        return slot;
      }
    }
    return minSlot;
  }

  function releaseClaimedSlot(groupSlug) {
    if (!claimedSlotNum) return;
    const lockKey = `ad_signage_slot_lock_${groupSlug || 'default'}_${claimedSlotNum}`;
    try {
      const raw = localStorage.getItem(lockKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.token === tabToken) {
          localStorage.removeItem(lockKey);
        }
      }
    } catch (_) {}
  }

  function getOrCreateScreenId(groupSlug, forceMinSlot = 1) {
    if (explicitScreenId) {
      return explicitScreenId;
    }
    const slug = groupSlug || 'default';
    let key;
    if (explicitSlot) {
      key = explicitSlot === '1' ? `ad_signage_screen_id_${slug}` : `ad_signage_screen_id_${slug}_slot${explicitSlot}`;
    } else {
      releaseClaimedSlot(slug);
      claimedSlotNum = claimAutoSlot(slug, forceMinSlot);
      key = claimedSlotNum === 1 ? `ad_signage_screen_id_${slug}` : `ad_signage_screen_id_${slug}_slot${claimedSlotNum}`;
      clearInterval(slotLockTimer);
      slotLockTimer = setInterval(() => {
        if (!claimedSlotNum) return;
        const lockKey = `ad_signage_slot_lock_${slug}_${claimedSlotNum}`;
        try {
          localStorage.setItem(lockKey, JSON.stringify({ token: tabToken, ts: Date.now() }));
        } catch (_) {}
      }, 2000);
    }

    let id = null;
    try {
      id = localStorage.getItem(key);
    } catch (_) {}
    if (!id) {
      id = generateId();
      try {
        localStorage.setItem(key, id);
      } catch (_) {}
    }
    return id;
  }

  window.addEventListener('pagehide', () => releaseClaimedSlot(initialGroup));
  window.addEventListener('beforeunload', () => releaseClaimedSlot(initialGroup));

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

  let screenId = getOrCreateScreenId(initialGroup);
  const autoSlotHint =
    !explicitScreenId && (explicitSlot && explicitSlot !== '1' ? explicitSlot : claimedSlotNum && claimedSlotNum > 1 ? String(claimedSlotNum) : '');
  let screenName =
    urlParams.get('name') ||
    getStoredScreenName(screenId) ||
    (autoSlotHint ? `หน้าจอ #${autoSlotHint}` : '');
  let currentGroupId = initialGroup;
  let screenKey = urlParams.get('key') || localStorage.getItem('ad_signage_screen_key') || '';

  if (urlParams.get('key')) {
    localStorage.setItem('ad_signage_screen_key', screenKey);
  }
  if (urlParams.get('name')) {
    saveStoredScreenName(screenId, screenName);
  }

  // --- Runtime State ---
  const PLAYER_VERSION = 'v7';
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

  function updateAudioButton() {
    const shouldMute = getEffectiveMuted();
    if (activeVideo && !autoplayBlocked) {
      activeVideo.muted = shouldMute;
    }
    const actuallyMuted = activeVideo ? activeVideo.muted : shouldMute;
    btnAudio.textContent = actuallyMuted ? '🔇 เปิดเสียง' : '🔊 ปิดเสียง';
    if (audioPrompt) {
      const showPrompt = Boolean(autoplayBlocked && !shouldMute && activeVideo && activeVideo.muted);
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
    updateAudioButton();
  }

  if (audioPrompt) {
    audioPrompt.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockUnmutedAudio();
    });
  }

  stage.addEventListener('click', () => {
    if (autoplayBlocked && !getEffectiveMuted() && activeVideo && activeVideo.muted) {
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

  function cleanupLayer(layer) {
    if (!layer) return;
    if (layer._video) {
      const v = layer._video;
      v._disposed = true;
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch (_) {}
      layer._video = null;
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
    } else if (item.type === 'webpage') {
      const iframe = document.createElement('iframe');
      iframe.className = 'web-frame';
      iframe.src = item.url;
      iframe.setAttribute('allow', 'autoplay; fullscreen');
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      layer.appendChild(iframe);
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
    currentGroup = group;
    currentGroupId = group.id || currentGroupId;
    hudGroup.textContent = group.name || group.id;

    // Cache latest playlist locally for offline resilience
    try {
      localStorage.setItem(`ad_signage_cache_${currentGroupId}`, JSON.stringify(group));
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

    // Unique slide render key (changes when item changes or text/url/theme changes)
    const slideKey = `${item.id}|${item.url || ''}|${item.title || ''}|${item.subtitle || ''}|${item.bgTheme || ''}`;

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

        if (group.mode === 'paused') {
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
      activeVideo.loop = items.length === 1;
      syncVideoPosition(activeVideo, group, forceResync);
    } else if (pendingLayer && pendingLayer._video) {
      pendingLayer._video.loop = items.length === 1;
      syncVideoPosition(pendingLayer._video, group, forceResync);
    }

    updateAudioButton();
  }

  // --- Video Playback Stall/Error Watchdog (24/7 Stability) ---
  setInterval(() => {
    if (!activeVideo || activeVideo._disposed || !currentGroup) return;
    if (currentGroup.mode !== 'playing') {
      videoStuckTicks = 0;
      return;
    }
    if (activeVideo.ended) return;

    const curT = activeVideo.currentTime;
    if (activeVideo.error || (activeVideo.paused && activeVideo.readyState >= 2)) {
      syncVideoPosition(activeVideo, currentGroup, true);
      videoStuckTicks = 0;
      return;
    }

    if (lastVideoTime >= 0 && Math.abs(curT - lastVideoTime) < 0.05) {
      videoStuckTicks += 1;
      if (videoStuckTicks >= 3) {
        videoStuckTicks = 0;
        try {
          if (activeVideo.readyState < 2 && activeVideo._mediaUrl) {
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

  // --- Load Cached Group Immediately (fast startup) ---
  try {
    const cachedRaw = localStorage.getItem(`ad_signage_cache_${currentGroupId}`);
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
      const qs = screenKey ? `?key=${encodeURIComponent(screenKey)}` : '';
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

  function sendHeartbeat() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const activeItem =
        currentGroup && currentGroup.items && currentGroup.items[currentGroup.currentIndex];
      ws.send(
        JSON.stringify({
          type: 'HEARTBEAT',
          resolution: `${window.screen.width}x${window.screen.height}`,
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
      res: `${window.screen.width}x${window.screen.height}`
    });
    if (explicitGroupOnConnect) params.set('explicitGroup', '1');
    if (screenName) params.set('name', screenName);
    if (screenKey) params.set('key', screenKey);

    const wsUrl = `${proto}//${window.location.host}/ws?${params.toString()}`;

    try {
      ws = new WebSocket(wsUrl);
    } catch (_) {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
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

    ws.onmessage = (event) => {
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
          hudName.textContent = screenName || 'หน้าจอโฆษณา';
          saveStoredScreenName(screenId, screenName);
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
          applyGroupState(msg.group, false);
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
          try {
            const u = new URL(window.location.href);
            if (msg.groupId === 'default') u.searchParams.delete('group');
            else u.searchParams.set('group', msg.groupId);
            window.history.replaceState(null, '', u.toString());
          } catch (_) {}
        }
        return;
      }

      if (msg.type === 'RELOAD') {
        window.location.reload();
      }
    };

    ws.onclose = (ev) => {
      clearInterval(timeSyncTimer);
      clearInterval(heartbeatTimer);
      setOnlineUI(false);
      // 4000 = another tab used the same screenId; auto-pick next free slot if not pinned explicitly
      if (ev.code === 4000 && !explicitScreenId && !explicitSlot) {
        const nextMin = Math.min(20, (claimedSlotNum || 1) + 1);
        screenId = getOrCreateScreenId(initialGroup, nextMin);
        screenName = getStoredScreenName(screenId) || `หน้าจอ #${claimedSlotNum || nextMin}`;
      }
      // 4001 = removed by admin, still allow reconnect if kept open
      if (ev.code === 1006 && !currentGroup) {
        fetchInitialHttp();
      }
      scheduleReconnect();
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch (_) {}
    };
  }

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
