'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const UPLOADS_DIR = path.resolve(process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'));
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function generateReadableRecoveryKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `ADS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function createDefaultState() {
  const now = Date.now();
  const initialUsername = (process.env.ADMIN_USER || 'admin').trim();
  const initialPassword = process.env.ADMIN_PASSWORD || 'admin1234';
  const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const envRecoveryKey = (process.env.ADMIN_RECOVERY_KEY || '').trim();
  let recoveryKeyHash = '';
  let recoveryKeySource = 'env';

  if (envRecoveryKey.length >= 6) {
    recoveryKeyHash = hashPassword(envRecoveryKey);
    recoveryKeySource = 'env';
  } else {
    const generated = generateReadableRecoveryKey();
    recoveryKeyHash = hashPassword(generated);
    recoveryKeySource = 'auto';
    console.log(`[Auth] Initial Recovery Key generated (save this safely): ${generated}`);
  }

  return {
    version: 2,
    auth: {
      username: initialUsername,
      passwordHash: hashPassword(initialPassword),
      recoveryKeyHash,
      recoveryKeySource,
      recoveryKeyUpdatedAt: now,
      sessionSecret,
      updatedAt: now
    },
    settings: {
      siteTitle: process.env.SITE_TITLE || 'ระบบจัดการหน้าจอโฆษณา',
      screenAccessKey: (process.env.SCREEN_ACCESS_KEY || '').trim(),
      globalBroadcastAll: false
    },
    groups: [
      {
        id: 'default',
        name: 'สาขาหลักสกลนคร',
        isGlobal: true,
        includeGlobal: true,
        mode: 'playing', // 'playing' | 'paused'
        currentIndex: 0,
        itemStartedAt: now,
        transition: 'fade', // 'fade' | 'none'
        fitMode: 'contain', // 'contain' | 'cover'
        showClock: false,
        muted: true,
        tickerEnabled: false,
        tickerText: '',
        tickerSpeedSec: 22,
        items: [
          {
            id: crypto.randomUUID(),
            type: 'announcement',
            title: 'ยินดีต้อนรับสู่ระบบหน้าจอโฆษณา',
            subtitle: 'อัปโหลดโฆษณาหลักเพื่อฉายออกทุกสาขา หรือเพิ่มสาขาเพื่ออัปโหลดโฆษณาเฉพาะสาขาได้ทันที',
            bgTheme: 'ocean',
            durationSec: 12,
            enabled: true,
            createdAt: now
          }
        ],
        createdAt: now,
        updatedAt: now
      }
    ],
    screens: {}
  };
}

class Store {
  constructor() {
    ensureDirs();
    this.state = this._load();
    this._saveTimer = null;
  }

  _load() {
    if (!fs.existsSync(STATE_FILE)) {
      const initial = createDefaultState();
      this._writeAtomic(initial);
      return initial;
    }

    try {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return this._normalize(parsed);
    } catch (err) {
      console.error('[Store] Failed to parse state.json, backing up corrupted file:', err.message);
      const backupPath = `${STATE_FILE}.corrupt.${Date.now()}`;
      try {
        fs.copyFileSync(STATE_FILE, backupPath);
      } catch (_) {}
      const initial = createDefaultState();
      this._writeAtomic(initial);
      return initial;
    }
  }

  _normalize(parsed) {
    const def = createDefaultState();
    const state = {
      version: 2,
      auth: { ...def.auth, ...(parsed.auth || {}) },
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        globalBroadcastAll: Boolean(parsed.settings && parsed.settings.globalBroadcastAll)
      },
      groups: Array.isArray(parsed.groups) && parsed.groups.length > 0 ? parsed.groups : def.groups,
      screens: parsed.screens && typeof parsed.screens === 'object' ? parsed.screens : {}
    };

    let shouldPersistAuth = false;
    const envRecoveryKey = (process.env.ADMIN_RECOVERY_KEY || '').trim();
    const hadRecoveryHash = Boolean(parsed.auth && parsed.auth.recoveryKeyHash);

    if (envRecoveryKey.length >= 6 && state.auth.recoveryKeySource !== 'custom') {
      if (!hadRecoveryHash || !verifyPassword(envRecoveryKey, state.auth.recoveryKeyHash)) {
        state.auth.recoveryKeyHash = hashPassword(envRecoveryKey);
        state.auth.recoveryKeySource = 'env';
        state.auth.recoveryKeyUpdatedAt = Date.now();
        shouldPersistAuth = true;
      }
    } else if (!hadRecoveryHash) {
      // Persist the auto-generated recovery key from def.auth so it stays valid across restarts
      shouldPersistAuth = true;
    }

    if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
      state.auth.sessionSecret = process.env.SESSION_SECRET;
    }

    for (const g of state.groups) {
      g.isGlobal = g.id === 'default';
      if (g.isGlobal && (g.name === 'ทุกหน้าจอหลัก (Main Group)' || g.name === 'โฆษณาหลัก (ออกทุกสาขา)')) {
        g.name = 'สาขาหลักสกลนคร';
      }
      g.includeGlobal = g.isGlobal ? true : g.includeGlobal !== false;
      g.mode = g.mode === 'paused' ? 'paused' : 'playing';
      g.currentIndex = Number.isInteger(g.currentIndex) && g.currentIndex >= 0 ? g.currentIndex : 0;
      g.itemStartedAt = Number.isFinite(g.itemStartedAt) ? g.itemStartedAt : Date.now();
      g.transition = g.transition === 'none' ? 'none' : 'fade';
      g.fitMode = g.fitMode === 'cover' ? 'cover' : 'contain';
      g.showClock = Boolean(g.showClock);
      g.muted = g.muted !== false;
      g.tickerEnabled = Boolean(g.tickerEnabled);
      g.tickerText = typeof g.tickerText === 'string' ? g.tickerText : '';
      g.tickerSpeedSec = Number.isFinite(g.tickerSpeedSec) ? Math.max(8, Math.min(90, g.tickerSpeedSec)) : 22;
      g.items = Array.isArray(g.items) ? g.items : [];
    }

    // Repair any orphaned screen.groupId pointing to a deleted branch
    const validGroupIds = new Set(state.groups.map((g) => g.id));
    for (const scr of Object.values(state.screens)) {
      if (!scr || typeof scr !== 'object') continue;
      if (!scr.groupId || !validGroupIds.has(scr.groupId)) {
        scr.groupId = 'default';
      }
      if (scr.initialUrlGroup && !validGroupIds.has(scr.initialUrlGroup)) {
        scr.initialUrlGroup = null;
      }
    }

    if (shouldPersistAuth) {
      try {
        this._writeAtomic(state);
      } catch (err) {
        console.error('[Store] Failed to persist recovery key update:', err.message);
      }
    }

    return state;
  }

  _writeAtomic(data) {
    ensureDirs();
    const tmpFile = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, STATE_FILE);
  }

  saveNow() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      this._writeAtomic(this.state);
    } catch (err) {
      console.error('[Store] Save failed:', err);
    }
  }

  saveSoon(delayMs = 250) {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, delayMs);
  }

  getGroup(groupId) {
    return this.state.groups.find((g) => g.id === groupId) || null;
  }

  getGlobalGroup() {
    return this.getGroup('default') || this.state.groups[0] || null;
  }

  getOwnEnabledItems(group) {
    if (!group || !Array.isArray(group.items)) return [];
    return group.items.filter((item) => item.enabled !== false);
  }

  /**
   * Returns the effective playable playlist for a group:
   * - For 'default' (Main): its own enabled items (scope = 'global')
   * - For any branch: its own enabled items cleanly (no hybrid mixing; Global Master Broadcast handles all-screens mode!)
   */
  getEffectiveEnabledItems(group) {
    if (!group) return [];
    const scope = group.id === 'default' ? 'global' : 'branch';
    return this.getOwnEnabledItems(group).map((it) => ({ ...it, _scope: scope }));
  }

  // Backward-compatible alias
  getEnabledItems(group) {
    return this.getEffectiveEnabledItems(group);
  }

  getSafeGroupPayload(group) {
    const enabledItems = this.getEffectiveEnabledItems(group);
    const safeIndex = enabledItems.length > 0 ? group.currentIndex % enabledItems.length : 0;

    const safeItems = enabledItems.map((it) => {
      if (it.type === 'livestream' && it.streamKind === 'rtsp' && it.streamKey) {
        const { sourceUrl, ...rest } = it;
        return {
          ...rest,
          url: `/api/live/rtsp/${encodeURIComponent(it.streamKey)}/stream.mp4`,
          hlsUrl: `/api/live/rtsp/${encodeURIComponent(it.streamKey)}/stream.m3u8`,
          snapshotUrl: `/api/live/rtsp/${encodeURIComponent(it.streamKey)}/frame.jpeg`
        };
      }
      return it;
    });

    return {
      id: group.id,
      name: group.name,
      isGlobal: group.id === 'default',
      mode: group.mode,
      currentIndex: safeIndex,
      itemStartedAt: group.itemStartedAt,
      transition: group.transition,
      fitMode: group.fitMode,
      showClock: group.showClock,
      muted: group.muted,
      tickerEnabled: group.tickerEnabled,
      tickerText: group.tickerText,
      tickerSpeedSec: group.tickerSpeedSec,
      items: safeItems,
      updatedAt: group.updatedAt
    };
  }

  isGlobalBroadcastActive() {
    if (!this.state.settings.globalBroadcastAll) return false;
    const globalGroup = this.getGlobalGroup();
    return Boolean(globalGroup && this.getOwnEnabledItems(globalGroup).length > 0);
  }

  /**
   * Returns the safe playback payload for a screen assigned to assignedGroupId.
   * - When Global Master Broadcast is active: serves Main ('default') ads to EVERY screen.
   * - When a branch has 0 enabled items: gracefully falls back to Main ('default') so screens never go black.
   * - Always preserves the screen's assignedGroupId so reconnects never lose branch assignment.
   */
  getScreenGroupPayload(assignedGroupId) {
    const assigned = this.getGroup(assignedGroupId) || this.getGlobalGroup();
    if (!assigned) return null;
    const globalGroup = this.getGlobalGroup();

    if (this.isGlobalBroadcastActive() && globalGroup) {
      const base = this.getSafeGroupPayload(globalGroup);
      return {
        ...base,
        id: assigned.id,
        name: 'สาขาหลักสกลนคร (ออกทุกจอ)',
        globalOverride: true
      };
    }

    if (
      assigned.id !== 'default' &&
      this.getOwnEnabledItems(assigned).length === 0 &&
      globalGroup &&
      this.getOwnEnabledItems(globalGroup).length > 0
    ) {
      const base = this.getSafeGroupPayload(globalGroup);
      return {
        ...base,
        id: assigned.id,
        name: assigned.name,
        fallbackGlobal: true
      };
    }

    return this.getSafeGroupPayload(assigned);
  }

  deleteUploadFileIfUnused(filename) {
    if (!filename) return;
    const base = path.basename(filename);
    const stillUsed = this.state.groups.some((g) =>
      g.items.some((item) => item.filename === base)
    );
    if (stillUsed) return;
    const fullPath = path.join(UPLOADS_DIR, base);
    if (fs.existsSync(fullPath)) {
      fs.unlink(fullPath, (err) => {
        if (err) console.warn('[Store] Failed to unlink file:', base, err.message);
      });
    }
  }
}

module.exports = {
  Store,
  DATA_DIR,
  UPLOADS_DIR,
  hashPassword,
  verifyPassword,
  generateReadableRecoveryKey
};
