'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const WebSocket = require('ws');

const { Store, UPLOADS_DIR, hashPassword, verifyPassword } = require('./store');
const {
  isAuthDisabled,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  createSessionCookie,
  clearSessionCookie,
  getAuthenticatedAdmin,
  requireAdminApi,
  requireAdminPage,
  verifyScreenKey
} = require('./auth');
const { SyncEngine } = require('./syncEngine');
const { Go2RtcBridge, parseLiveStreamInput } = require('./liveStream');

const PORT = parseInt(process.env.PORT || '3000', 10);
const MAX_UPLOAD_MB = Math.max(10, parseInt(process.env.MAX_UPLOAD_MB || '250', 10));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const ALLOWED_VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v']);

const store = new Store();
const syncEngine = new SyncEngine(store);
const liveBridge = new Go2RtcBridge();
syncEngine.start();

// Sync saved RTSP camera streams into go2rtc after boot (and retry once after 4s)
liveBridge.syncAllFromStore(store).catch(() => {});
setTimeout(() => {
  liveBridge.syncAllFromStore(store).catch(() => {});
}, 4000).unref();

function findRtspItemByStreamKey(streamKey) {
  if (!streamKey) return null;
  for (const g of store.state.groups || []) {
    for (const it of g.items || []) {
      if (it.type === 'livestream' && it.streamKind === 'rtsp' && it.streamKey === streamKey) {
        return it;
      }
    }
  }
  return null;
}

function isLiveAccessAllowed(req) {
  return verifyScreenKey(req, store) || Boolean(getAuthenticatedAdmin(req, store));
}

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false, // Allows inline PWA scripts, embedded web/YouTube slides, and local media
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);
app.use(express.json({ limit: '2mb' }));

// Static assets & uploaded media (express.static natively supports HTTP Range 206 for Safari MP4!)
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '7d',
    etag: true,
    acceptRanges: true,
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // Prevent Safari from caching broken partial responses unexpectedly
      if (/\.(mp4|mov|m4v|webm)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    }
  })
);

app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (/\.(html|js|css)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (/\.apk$/i.test(filePath)) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', 'attachment; filename="AdScreen-TV.apk"');
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  })
);

// --- Multer upload configuration ---
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXT.has(ext) || ALLOWED_VIDEO_EXT.has(ext) ? ext : '.bin';
    const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    cb(null, unique);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_MB * 1024 * 1024
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const isImage = ALLOWED_IMAGE_EXT.has(ext) && (mime.startsWith('image/') || mime === 'application/octet-stream');
    const isVideo = ALLOWED_VIDEO_EXT.has(ext) && (mime.startsWith('video/') || mime === 'application/octet-stream');
    if (!isImage && !isVideo) {
      return cb(new Error('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, GIF) และวิดีโอ (MP4, WEBM, MOV) เท่านั้น'));
    }
    cb(null, true);
  }
});

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

// ============================================================
// Page Routes
// ============================================================
app.get('/', (_req, res) => {
  res.redirect('/admin');
});

app.get('/login', (req, res) => {
  if (getAuthenticatedAdmin(req, store)) {
    return res.redirect('/admin');
  }
  res.sendFile(path.join(PUBLIC_DIR, 'login.html'));
});

app.get('/admin', requireAdminPage(store), (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.get('/screen', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(PUBLIC_DIR, 'screen.html'));
});

app.get('/screen/:groupId', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(PUBLIC_DIR, 'screen.html'));
});

// ============================================================
// Health & Public Endpoints (for Player Screens)
// ============================================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    serverTime: Date.now(),
    groups: store.state.groups.length,
    onlineScreens: syncEngine.listScreens().filter((s) => s.online).length
  });
});

app.get('/api/public/group/:groupId', (req, res) => {
  if (!verifyScreenKey(req, store)) {
    return res.status(403).json({ error: 'รหัสผ่านเข้าดูหน้าจอ (Screen Key) ไม่ถูกต้อง', keyRequired: true });
  }
  const reqScreenId = typeof req.query.screenId === 'string' ? req.query.screenId.trim().slice(0, 64) : '';
  const explicitGroup = req.query.explicitGroup === '1';
  const savedScreen = reqScreenId ? store.state.screens[reqScreenId] : null;
  const savedGroupValid = Boolean(savedScreen?.groupId && store.getGroup(savedScreen.groupId));

  let targetGroupId = req.params.groupId;
  if (savedScreen && savedGroupValid) {
    const urlSwitched =
      explicitGroup &&
      store.getGroup(req.params.groupId) &&
      req.params.groupId !== savedScreen.groupId &&
      req.params.groupId !== savedScreen.initialUrlGroup;
    if (!urlSwitched) {
      targetGroupId = savedScreen.groupId;
    }
  }

  const group = store.getGroup(targetGroupId) || store.state.groups[0];
  if (!group) {
    return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });
  }
  res.json({
    serverTime: Date.now(),
    siteTitle: store.state.settings.siteTitle,
    screen: savedScreen
      ? { screenId: savedScreen.screenId, name: savedScreen.name, groupId: group.id }
      : null,
    group: store.getScreenGroupPayload(group.id)
  });
});

// ============================================================
// Live RTSP Relay Endpoints (Protected by Screen Key or Admin Session)
// ============================================================
app.get('/api/live/rtsp/:streamKey/stream.mp4', async (req, res) => {
  if (!isLiveAccessAllowed(req)) {
    return res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึงภาพสดนี้' });
  }
  const streamKey = String(req.params.streamKey || '');
  const item = findRtspItemByStreamKey(streamKey);
  if (!item) return res.status(404).json({ error: 'ไม่พบกล้องหรือสตรีมนี้' });

  await liveBridge.ensureRegistered(streamKey, item.sourceUrl, Boolean(item.transcodeH264));
  liveBridge.proxyStream(req, res, `/api/stream.mp4?src=${encodeURIComponent(streamKey)}`, { streamKey });
});

app.get('/api/live/rtsp/:streamKey/stream.m3u8', async (req, res) => {
  if (!isLiveAccessAllowed(req)) {
    return res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึงภาพสดนี้' });
  }
  const streamKey = String(req.params.streamKey || '');
  const item = findRtspItemByStreamKey(streamKey);
  if (!item) return res.status(404).json({ error: 'ไม่พบกล้องหรือสตรีมนี้' });

  await liveBridge.ensureRegistered(streamKey, item.sourceUrl, Boolean(item.transcodeH264));
  const screenKey = String(req.query?.key || '').trim();
  liveBridge.proxyStream(req, res, `/api/stream.m3u8?src=${encodeURIComponent(streamKey)}`, {
    streamKey,
    rewriteHlsPrefix: `/api/live/rtsp/${encodeURIComponent(streamKey)}/hls`,
    screenKey
  });
});

app.get('/api/live/rtsp/:streamKey/hls/*', async (req, res) => {
  if (!isLiveAccessAllowed(req)) {
    return res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึงภาพสดนี้' });
  }
  const streamKey = String(req.params.streamKey || '');
  const item = findRtspItemByStreamKey(streamKey);
  if (!item) return res.status(404).json({ error: 'ไม่พบกล้องหรือสตรีมนี้' });

  const subPath = String(req.params[0] || '').replace(/^\/+/, '');
  const qsParams = new URLSearchParams(req.query);
  qsParams.delete('key');
  const qs = qsParams.toString();
  const upstreamPath = `/api/hls/${subPath}${qs ? `?${qs}` : ''}`;
  const isM3u8 = /\.m3u8$/i.test(subPath);
  const screenKey = String(req.query?.key || '').trim();

  liveBridge.proxyStream(req, res, upstreamPath, {
    streamKey,
    rewriteHlsPrefix: isM3u8 ? `/api/live/rtsp/${encodeURIComponent(streamKey)}/hls` : '',
    screenKey
  });
});

app.get('/api/live/rtsp/:streamKey/frame.jpeg', async (req, res) => {
  if (!isLiveAccessAllowed(req)) {
    return res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึงภาพสดนี้' });
  }
  const streamKey = String(req.params.streamKey || '');
  const item = findRtspItemByStreamKey(streamKey);
  if (!item) return res.status(404).json({ error: 'ไม่พบกล้องหรือสตรีมนี้' });

  await liveBridge.ensureRegistered(streamKey, item.sourceUrl, Boolean(item.transcodeH264));
  liveBridge.proxyStream(req, res, `/api/frame.jpeg?src=${encodeURIComponent(streamKey)}`, { streamKey });
});

// ============================================================
// Auth API
// ============================================================
app.post('/api/auth/login', (req, res) => {
  const ip = getClientIp(req);
  const rate = checkLoginRateLimit(ip);
  if (!rate.allowed) {
    return res.status(429).json({
      error: `ลองเข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารออีก ${rate.retryAfterSec} วินาที`
    });
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (
    username !== store.state.auth.username ||
    !verifyPassword(password, store.state.auth.passwordHash)
  ) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
  }

  clearLoginAttempts(ip);
  createSessionCookie(res, req, username, store.state.auth.sessionSecret, store.state.auth.updatedAt);
  res.json({ ok: true, username });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const admin = getAuthenticatedAdmin(req, store);
  if (!admin) return res.status(401).json({ authenticated: false });
  res.json({
    authenticated: true,
    username: admin.sub,
    siteTitle: store.state.settings.siteTitle
  });
});

app.post('/api/auth/change-password', requireAdminApi(store), (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!verifyPassword(currentPassword, store.state.auth.passwordHash)) {
    return res.status(400).json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมี 6–128 ตัวอักษร' });
  }

  store.state.auth.passwordHash = hashPassword(newPassword);
  store.state.auth.updatedAt = Math.max(Date.now(), (store.state.auth.updatedAt || 0) + 1);
  store.saveNow();

  createSessionCookie(res, req, store.state.auth.username, store.state.auth.sessionSecret, store.state.auth.updatedAt);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const ip = getClientIp(req);
  const rate = checkLoginRateLimit(ip);
  if (!rate.allowed) {
    return res.status(429).json({
      error: `ลองหลายครั้งเกินไป กรุณารออีก ${rate.retryAfterSec} วินาที`
    });
  }

  const username = String(req.body?.username || '').trim();
  const recoveryKey = String(req.body?.recoveryKey || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!username || !recoveryKey) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้และรหัสกู้คืน (Recovery Key)' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' });
  }

  const storedRecoveryHash = store.state.auth.recoveryKeyHash || '';
  if (!storedRecoveryHash) {
    return res.status(400).json({ error: 'ยังไม่ได้ตั้งค่ารหัสกู้คืนในเซิร์ฟเวอร์' });
  }

  // Always run scrypt verify to keep timing uniform
  const keyValid = verifyPassword(recoveryKey, storedRecoveryHash);
  const userValid = username === store.state.auth.username;

  if (!userValid || !keyValid) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสกู้คืน (Recovery Key) ไม่ถูกต้อง' });
  }

  clearLoginAttempts(ip);
  store.state.auth.passwordHash = hashPassword(newPassword);
  store.state.auth.updatedAt = Math.max(Date.now(), (store.state.auth.updatedAt || 0) + 1);
  store.saveNow();
  clearSessionCookie(res);

  res.json({ ok: true, username: store.state.auth.username });
});

app.post('/api/auth/recovery-key', requireAdminApi(store), (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newRecoveryKey = String(req.body?.newRecoveryKey || '').trim();

  if (!verifyPassword(currentPassword, store.state.auth.passwordHash)) {
    return res.status(400).json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
  }
  if (newRecoveryKey.length < 6 || newRecoveryKey.length > 64) {
    return res.status(400).json({ error: 'รหัสกู้คืนต้องมี 6–64 ตัวอักษร' });
  }

  store.state.auth.recoveryKeyHash = hashPassword(newRecoveryKey);
  store.state.auth.recoveryKeySource = 'custom';
  store.state.auth.recoveryKeyUpdatedAt = Date.now();
  store.saveNow();

  res.json({
    ok: true,
    recoveryKeyConfigured: true,
    recoveryKeySource: 'custom',
    recoveryKeyUpdatedAt: store.state.auth.recoveryKeyUpdatedAt
  });
});

// ============================================================
// Admin API: State, Settings, Groups
// ============================================================
const adminGuard = requireAdminApi(store);

app.get('/api/admin/bootstrap', adminGuard, (_req, res) => {
  res.json({
    serverTime: Date.now(),
    maxUploadMb: MAX_UPLOAD_MB,
    authDisabled: isAuthDisabled(),
    authInfo: {
      username: store.state.auth.username,
      recoveryKeyConfigured: Boolean(store.state.auth.recoveryKeyHash),
      recoveryKeySource: store.state.auth.recoveryKeySource || 'env',
      recoveryKeyUpdatedAt: store.state.auth.recoveryKeyUpdatedAt || null
    },
    settings: store.state.settings,
    groups: store.state.groups.map((g) => syncEngine._buildAdminGroupView(g)),
    screens: syncEngine.listScreens()
  });
});

app.get('/api/admin/live/status', adminGuard, async (_req, res) => {
  const status = await liveBridge.checkHealth();
  res.json({ ok: true, go2rtc: status });
});

app.put('/api/admin/settings', adminGuard, (req, res) => {
  if (typeof req.body?.siteTitle === 'string') {
    store.state.settings.siteTitle = req.body.siteTitle.trim().slice(0, 80) || 'ระบบจัดการหน้าจอโฆษณา';
  }
  if (typeof req.body?.screenAccessKey === 'string') {
    store.state.settings.screenAccessKey = req.body.screenAccessKey.trim().slice(0, 64);
  }
  if (typeof req.body?.globalBroadcastAll === 'boolean') {
    syncEngine.setGlobalBroadcastAll(req.body.globalBroadcastAll);
    return res.json({ ok: true, settings: store.state.settings });
  }
  store.saveNow();
  syncEngine.broadcastSettingsToAdmins();
  res.json({ ok: true, settings: store.state.settings });
});

app.post('/api/admin/groups', adminGuard, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'กรุณาระบุชื่อกลุ่มหน้าจอ' });

  const rawSlug = String(req.body?.id || name)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  let id = rawSlug || `branch-${crypto.randomBytes(3).toString('hex')}`;
  if (store.getGroup(id)) {
    id = `${id}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const now = Date.now();
  const group = {
    id,
    name,
    isGlobal: false,
    includeGlobal: req.body?.includeGlobal !== false,
    mode: 'playing',
    currentIndex: 0,
    itemStartedAt: now,
    transition: 'fade',
    fitMode: 'contain',
    showClock: false,
    muted: true,
    tickerEnabled: false,
    tickerText: '',
    tickerSpeedSec: 22,
    items: [],
    createdAt: now,
    updatedAt: now
  };

  store.state.groups.push(group);
  store.saveNow();
  syncEngine.broadcastAllGroupsToAdmins();
  res.status(201).json({ ok: true, group: syncEngine._buildAdminGroupView(group) });
});

app.put('/api/admin/groups/:groupId', adminGuard, (req, res) => {
  const group = store.getGroup(req.params.groupId);
  if (!group) return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });

  const b = req.body || {};
  if (typeof b.name === 'string' && b.name.trim()) {
    group.name = b.name.trim().slice(0, 60);
  }
  if (typeof b.includeGlobal === 'boolean' && group.id !== 'default') {
    const changed = group.includeGlobal !== b.includeGlobal;
    group.includeGlobal = b.includeGlobal;
    const eff = store.getEffectiveEnabledItems(group);
    if (changed || group.currentIndex >= eff.length) {
      group.currentIndex = 0;
      group.itemStartedAt = Date.now();
      group.pausedElapsedMs = 0;
    }
  }
  const updatedFields = {};
  if (b.transition === 'fade' || b.transition === 'none') {
    group.transition = b.transition;
    updatedFields.transition = b.transition;
  }
  if (b.fitMode === 'contain' || b.fitMode === 'cover') {
    group.fitMode = b.fitMode;
    updatedFields.fitMode = b.fitMode;
  }
  if (typeof b.showClock === 'boolean') {
    group.showClock = b.showClock;
    updatedFields.showClock = b.showClock;
  }
  if (typeof b.muted === 'boolean') {
    group.muted = b.muted;
    updatedFields.muted = b.muted;
  }
  if (typeof b.tickerEnabled === 'boolean') {
    group.tickerEnabled = b.tickerEnabled;
    updatedFields.tickerEnabled = b.tickerEnabled;
  }
  if (typeof b.tickerText === 'string') {
    group.tickerText = b.tickerText.slice(0, 500);
    updatedFields.tickerText = group.tickerText;
  }
  if (b.tickerSpeedSec !== undefined) {
    const spd = Number(b.tickerSpeedSec);
    if (Number.isFinite(spd)) {
      group.tickerSpeedSec = Math.max(8, Math.min(90, Math.round(spd)));
      updatedFields.tickerSpeedSec = group.tickerSpeedSec;
    }
  }

  const now = Date.now();
  group.updatedAt = now;

  // When changing display/audio/clock/ticker controls from Main ('default'),
  // propagate those updated settings to ALL branches immediately!
  if (group.id === 'default' && Object.keys(updatedFields).length > 0) {
    for (const branch of store.state.groups) {
      if (branch.id === 'default') continue;
      Object.assign(branch, updatedFields);
      branch.updatedAt = now;
    }
  }

  store.saveNow();
  syncEngine.broadcastGroupState(group.id);
  res.json({ ok: true, group: syncEngine._buildAdminGroupView(group) });
});

app.delete('/api/admin/groups/:groupId', adminGuard, (req, res) => {
  const groupId = req.params.groupId;
  if (groupId === 'default' || store.state.groups.length <= 1) {
    return res.status(400).json({ error: 'ไม่สามารถลบกลุ่มหลัก (default) ได้' });
  }
  const idx = store.state.groups.findIndex((g) => g.id === groupId);
  if (idx === -1) return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });

  const [removed] = store.state.groups.splice(idx, 1);

  // Move screens in deleted group back to default
  const fallbackGroup = store.getGlobalGroup() || store.state.groups[0];
  const fallbackId = fallbackGroup ? fallbackGroup.id : 'default';
  for (const screen of Object.values(store.state.screens)) {
    if (screen.groupId === groupId) {
      syncEngine.reassignScreen(screen.screenId, fallbackId);
    }
  }

  // Cleanup unused files & RTSP relay streams
  for (const item of removed.items || []) {
    if (item.filename) store.deleteUploadFileIfUnused(item.filename);
    if (item.streamKind === 'rtsp' && item.streamKey) {
      liveBridge.removeStream(item.streamKey).catch(() => {});
    }
  }

  store.saveNow();
  syncEngine.broadcastAllGroupsToAdmins();
  syncEngine.broadcastScreensToAdmins();
  res.json({
    ok: true,
    deletedId: groupId,
    groups: store.state.groups.map((g) => syncEngine._buildAdminGroupView(g))
  });
});

// ============================================================
// Admin API: Playlist Items (Upload Media / Announcement / Web URL)
// ============================================================
app.post('/api/admin/groups/:groupId/items/upload', adminGuard, upload.single('file'), (req, res) => {
  const group = store.getGroup(req.params.groupId);
  if (!group) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'กรุณาเลือกไฟล์รูปภาพหรือวิดีโอ' });
  }

  const ext = path.extname(req.file.filename).toLowerCase();
  const isVideo = ALLOWED_VIDEO_EXT.has(ext);
  const rawTitle = String(req.body?.title || '').trim();
  // Decode UTF-8 original filename cleanly (multer latin1 quirk)
  let fallbackName = req.file.originalname || req.file.filename;
  try {
    fallbackName = Buffer.from(fallbackName, 'latin1').toString('utf8');
  } catch (_) {}

  const parsedDuration = Number(req.body?.durationSec);
  const durationSec = Number.isFinite(parsedDuration) && parsedDuration >= 2
    ? Math.min(3600, Math.round(parsedDuration))
    : isVideo
      ? 30
      : 10;

  const now = Date.now();
  const item = {
    id: crypto.randomUUID(),
    type: isVideo ? 'video' : 'image',
    title: (rawTitle || fallbackName.replace(/\.[^.]+$/, '')).slice(0, 100),
    filename: req.file.filename,
    url: `/uploads/${req.file.filename}`,
    sizeBytes: req.file.size,
    durationSec,
    enabled: true,
    createdAt: now
  };

  const wasEmpty = store.getEnabledItems(group).length === 0;
  group.items.push(item);
  if (wasEmpty) {
    group.currentIndex = 0;
    group.itemStartedAt = now;
  }
  group.updatedAt = now;
  store.saveNow();
  syncEngine.broadcastGroupState(group.id);

  res.status(201).json({ ok: true, item, group: syncEngine._buildAdminGroupView(group) });
});

app.post('/api/admin/groups/:groupId/items/special', adminGuard, async (req, res) => {
  const group = store.getGroup(req.params.groupId);
  if (!group) return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });

  const b = req.body || {};
  const type = b.type === 'webpage' ? 'webpage' : b.type === 'livestream' ? 'livestream' : 'announcement';
  const maxDur = type === 'livestream' ? 86400 : 3600;
  const defaultDur = type === 'livestream' ? 60 : 12;
  const durationSec = Math.max(3, Math.min(maxDur, Math.round(Number(b.durationSec) || defaultDur)));
  const now = Date.now();

  let item;
  if (type === 'livestream') {
    let parsed;
    try {
      parsed = parseLiveStreamInput(b.url, {
        transcodeH264: Boolean(b.transcodeH264),
        forceKind: b.streamKind
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    if (parsed.streamKind === 'rtsp') {
      const streamKey = `cam_${crypto.randomBytes(4).toString('hex')}`;
      await liveBridge.registerStream(streamKey, parsed.sourceUrl, parsed.transcodeH264);
      item = {
        id: crypto.randomUUID(),
        type: 'livestream',
        streamKind: 'rtsp',
        streamKey,
        title: String(b.title || 'กล้องวงจรปิด (RTSP)').trim().slice(0, 100),
        sourceUrl: parsed.sourceUrl,
        displayUrl: parsed.displayUrl,
        transcodeH264: parsed.transcodeH264,
        url: `/api/live/rtsp/${encodeURIComponent(streamKey)}/stream.mp4`,
        hlsUrl: `/api/live/rtsp/${encodeURIComponent(streamKey)}/stream.m3u8`,
        snapshotUrl: `/api/live/rtsp/${encodeURIComponent(streamKey)}/frame.jpeg`,
        durationSec,
        enabled: true,
        createdAt: now
      };
    } else {
      item = {
        id: crypto.randomUUID(),
        type: 'livestream',
        streamKind: parsed.streamKind,
        title: String(b.title || (parsed.streamKind === 'youtube' ? 'ถ่ายทอดสด YouTube' : 'ถ่ายทอดสด (Live)')).trim().slice(0, 100),
        sourceUrl: parsed.sourceUrl,
        displayUrl: parsed.displayUrl,
        url: parsed.playUrl,
        videoId: parsed.videoId || undefined,
        durationSec,
        enabled: true,
        createdAt: now
      };
    }
  } else if (type === 'webpage') {
    const rawUrl = String(b.url || '').trim();
    if (!/^https?:\/\//i.test(rawUrl)) {
      return res.status(400).json({ error: 'URL ต้องขึ้นต้นด้วย http:// หรือ https://' });
    }
    item = {
      id: crypto.randomUUID(),
      type: 'webpage',
      title: String(b.title || rawUrl).trim().slice(0, 100),
      url: rawUrl,
      durationSec,
      enabled: true,
      createdAt: now
    };
  } else {
    const title = String(b.title || '').trim().slice(0, 140);
    if (!title) return res.status(400).json({ error: 'กรุณากรอกข้อความหัวข้อประกาศ' });
    const allowedThemes = new Set(['ocean', 'sunset', 'emerald', 'royal', 'crimson', 'dark']);
    item = {
      id: crypto.randomUUID(),
      type: 'announcement',
      title,
      subtitle: String(b.subtitle || '').trim().slice(0, 400),
      bgTheme: allowedThemes.has(b.bgTheme) ? b.bgTheme : 'ocean',
      durationSec,
      enabled: true,
      createdAt: now
    };
  }

  const wasEmpty = store.getEnabledItems(group).length === 0;
  group.items.push(item);
  if (wasEmpty) {
    group.currentIndex = 0;
    group.itemStartedAt = now;
  }
  group.updatedAt = now;
  store.saveNow();
  syncEngine.broadcastGroupState(group.id);

  res.status(201).json({ ok: true, item, group: syncEngine._buildAdminGroupView(group) });
});

app.put('/api/admin/groups/:groupId/items/:itemId', adminGuard, async (req, res) => {
  const group = store.getGroup(req.params.groupId);
  if (!group) return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });
  const item = group.items.find((it) => it.id === req.params.itemId);
  if (!item) return res.status(404).json({ error: 'ไม่พบรายการสื่อ' });

  const b = req.body || {};
  if (typeof b.title === 'string' && b.title.trim()) {
    item.title = b.title.trim().slice(0, 140);
  }
  if (item.type === 'announcement') {
    const allowedThemes = new Set(['ocean', 'sunset', 'emerald', 'royal', 'crimson', 'dark']);
    if (typeof b.subtitle === 'string') item.subtitle = b.subtitle.trim().slice(0, 400);
    if (typeof b.bgTheme === 'string' && allowedThemes.has(b.bgTheme)) item.bgTheme = b.bgTheme;
  }
  if (item.type === 'webpage' && typeof b.url === 'string' && /^https?:\/\//i.test(b.url.trim())) {
    item.url = b.url.trim();
  }
  if (item.type === 'livestream') {
    const nextUrl = typeof b.url === 'string' && b.url.trim() ? b.url.trim() : item.sourceUrl || item.url;
    const nextTranscode = b.transcodeH264 !== undefined ? Boolean(b.transcodeH264) : Boolean(item.transcodeH264);
    if (b.url !== undefined || b.transcodeH264 !== undefined) {
      let parsed;
      try {
        parsed = parseLiveStreamInput(nextUrl, { transcodeH264: nextTranscode });
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
      if (item.streamKind === 'rtsp' && parsed.streamKind !== 'rtsp' && item.streamKey) {
        liveBridge.removeStream(item.streamKey).catch(() => {});
        delete item.streamKey;
        delete item.hlsUrl;
        delete item.snapshotUrl;
      }
      item.streamKind = parsed.streamKind;
      item.sourceUrl = parsed.sourceUrl;
      item.displayUrl = parsed.displayUrl;
      item.transcodeH264 = parsed.transcodeH264;
      if (parsed.streamKind === 'rtsp') {
        if (!item.streamKey) item.streamKey = `cam_${crypto.randomBytes(4).toString('hex')}`;
        item.url = `/api/live/rtsp/${encodeURIComponent(item.streamKey)}/stream.mp4`;
        item.hlsUrl = `/api/live/rtsp/${encodeURIComponent(item.streamKey)}/stream.m3u8`;
        item.snapshotUrl = `/api/live/rtsp/${encodeURIComponent(item.streamKey)}/frame.jpeg`;
        await liveBridge.registerStream(item.streamKey, item.sourceUrl, item.transcodeH264);
      } else {
        item.url = parsed.playUrl;
        item.videoId = parsed.videoId || undefined;
      }
    }
  }
  if (b.durationSec !== undefined) {
    const d = Number(b.durationSec);
    const maxDur = item.type === 'livestream' ? 86400 : 3600;
    if (Number.isFinite(d) && d >= 2) {
      item.durationSec = Math.min(maxDur, Math.round(d));
    }
  }
  const now = Date.now();
  if (typeof b.enabled === 'boolean') {
    item.enabled = b.enabled;
  }

  const enabled = store.getEnabledItems(group);
  if (group.currentIndex >= enabled.length) {
    group.currentIndex = 0;
    group.itemStartedAt = now;
  }
  group.updatedAt = now;
  store.saveNow();
  syncEngine.broadcastGroupState(group.id);

  res.json({ ok: true, item, group: syncEngine._buildAdminGroupView(group) });
});

app.post('/api/admin/groups/:groupId/reorder', adminGuard, (req, res) => {
  const group = store.getGroup(req.params.groupId);
  if (!group) return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });

  const orderIds = req.body?.itemIds;
  if (!Array.isArray(orderIds)) {
    return res.status(400).json({ error: 'ข้อมูลลำดับไม่ถูกต้อง' });
  }

  const map = new Map(group.items.map((it) => [it.id, it]));
  const reordered = [];
  for (const id of orderIds) {
    if (map.has(id)) {
      reordered.push(map.get(id));
      map.delete(id);
    }
  }
  for (const leftover of map.values()) {
    reordered.push(leftover);
  }

  group.items = reordered;
  group.updatedAt = Date.now();
  store.saveNow();
  syncEngine.broadcastGroupState(group.id);

  res.json({ ok: true, group: syncEngine._buildAdminGroupView(group) });
});

app.delete('/api/admin/groups/:groupId/items/:itemId', adminGuard, (req, res) => {
  const group = store.getGroup(req.params.groupId);
  if (!group) return res.status(404).json({ error: 'ไม่พบกลุ่มหน้าจอ' });

  const idx = group.items.findIndex((it) => it.id === req.params.itemId);
  if (idx === -1) return res.status(404).json({ error: 'ไม่พบรายการสื่อ' });

  const now = Date.now();
  const [removed] = group.items.splice(idx, 1);
  if (removed.filename) {
    store.deleteUploadFileIfUnused(removed.filename);
  }
  if (removed.streamKind === 'rtsp' && removed.streamKey) {
    liveBridge.removeStream(removed.streamKey).catch(() => {});
  }

  const enabled = store.getEnabledItems(group);
  if (group.currentIndex >= enabled.length) {
    group.currentIndex = 0;
    group.itemStartedAt = now;
  }
  group.updatedAt = now;
  store.saveNow();
  syncEngine.broadcastGroupState(group.id);

  res.json({ ok: true, group: syncEngine._buildAdminGroupView(group) });
});

// ============================================================
// Admin API: Real-Time Sync Controls
// ============================================================
app.post('/api/admin/groups/:groupId/control', adminGuard, (req, res) => {
  const groupId = req.params.groupId;
  const action = String(req.body?.action || '');

  switch (action) {
    case 'play':
      syncEngine.setGroupMode(groupId, 'playing');
      break;
    case 'pause':
      syncEngine.setGroupMode(groupId, 'paused');
      break;
    case 'next':
      syncEngine.stepGroup(groupId, 1);
      break;
    case 'prev':
      syncEngine.stepGroup(groupId, -1);
      break;
    case 'jump':
      if (!syncEngine.jumpToItem(groupId, req.body?.itemId ?? Number(req.body?.index ?? 0))) {
        return res.status(400).json({ error: 'ไม่สามารถข้ามไปยังรายการที่เลือกได้ (อาจถูกปิดใช้งานอยู่)' });
      }
      break;
    case 'resync':
      syncEngine.forceResyncGroup(groupId);
      break;
    case 'reload':
      syncEngine.reloadGroup(groupId);
      break;
    default:
      return res.status(400).json({ error: 'คำสั่งควบคุมไม่ถูกต้อง' });
  }

  const group = store.getGroup(groupId);
  res.json({ ok: true, group: group ? syncEngine._buildAdminGroupView(group) : null });
});

// ============================================================
// Admin API: Remote Screen Management
// ============================================================
app.put('/api/admin/screens/:screenId', adminGuard, (req, res) => {
  const { screenId } = req.params;
  if (!store.state.screens[screenId]) {
    return res.status(404).json({ error: 'ไม่พบข้อมูลหน้าจอนี้' });
  }
  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    syncEngine.renameScreen(screenId, req.body.name.trim().slice(0, 60));
  }
  if (typeof req.body?.groupId === 'string' && req.body.groupId) {
    if (!syncEngine.reassignScreen(screenId, req.body.groupId)) {
      return res.status(400).json({ error: 'ไม่พบกลุ่มหน้าจอปลายทาง' });
    }
  }
  res.json({ ok: true, screens: syncEngine.listScreens() });
});

app.post('/api/admin/screens/:screenId/reload', adminGuard, (req, res) => {
  syncEngine.reloadScreen(req.params.screenId);
  res.json({ ok: true });
});

app.delete('/api/admin/screens/offline', adminGuard, (_req, res) => {
  const removed = syncEngine.purgeOfflineScreens();
  res.json({ ok: true, removed, screens: syncEngine.listScreens() });
});

app.delete('/api/admin/screens/:screenId', adminGuard, (req, res) => {
  syncEngine.removeScreenRecord(req.params.screenId);
  res.json({ ok: true, screens: syncEngine.listScreens() });
});

// Multer & global error handler
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `ไฟล์มีขนาดใหญ่เกินกำหนด (สูงสุด ${MAX_UPLOAD_MB} MB)` });
    }
    return res.status(400).json({ error: `อัปโหลดไฟล์ไม่สำเร็จ: ${err.message}` });
  }
  if (err) {
    console.error('[Server Error]', err.message);
    return res.status(400).json({ error: err.message || 'เกิดข้อผิดพลาดในเซิร์ฟเวอร์' });
  }
  res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในระบบ' });
});

// ============================================================
// HTTP Server + WebSocket Server
// ============================================================
const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
const wss = new WebSocket.Server({ noServer: true, maxPayload: 64 * 1024 });

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled Rejection:', reason);
});

server.on('upgrade', (req, socket, head) => {
  let urlObj;
  try {
    urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch (_) {
    socket.destroy();
    return;
  }

  if (urlObj.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const role = urlObj.searchParams.get('role') || 'screen';

  if (role === 'admin') {
    const admin = getAuthenticatedAdmin(req, store);
    if (!admin) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      syncEngine.registerAdmin(ws);
    });
    return;
  }

  // Screen WebSocket connection
  const key = urlObj.searchParams.get('key') || '';
  if (!verifyScreenKey(key, store)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }

  const screenId = (urlObj.searchParams.get('screenId') || crypto.randomUUID()).slice(0, 64);
  const groupId = (urlObj.searchParams.get('group') || 'default').slice(0, 64);
  const explicitGroup = urlObj.searchParams.get('explicitGroup') === '1';
  const name = (urlObj.searchParams.get('name') || '').slice(0, 60);
  const resolution = (urlObj.searchParams.get('res') || '').slice(0, 32);

  wss.handleUpgrade(req, socket, head, (ws) => {
    syncEngine.registerScreen(ws, {
      screenId,
      requestedGroupId: groupId,
      explicitGroup,
      name,
      userAgent: req.headers['user-agent'] || '',
      ip: getClientIp(req),
      resolution
    });
  });
});

function gracefulShutdown(signal) {
  console.log(`[Server] Received ${signal}, saving state and shutting down...`);
  syncEngine.stop();
  store.saveNow();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Ad Signage Server] Running on http://0.0.0.0:${PORT}`);
  console.log(`[Ad Signage Server] Admin: /admin | Display Player: /screen`);
});
