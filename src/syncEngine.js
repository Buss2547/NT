'use strict';

const WebSocket = require('ws');

function detectDeviceType(ua = '') {
  const s = String(ua);
  if (/iPad|Macintosh.*Mobile/i.test(s)) return 'iPad';
  if (/iPhone/i.test(s)) return 'iPhone';
  if (/Android/i.test(s)) return 'Android';
  if (/Windows/i.test(s)) return 'Windows PC';
  if (/Macintosh|Mac OS X/i.test(s)) return 'Mac';
  if (/Linux/i.test(s)) return 'Linux';
  return 'Browser';
}

const AUTO_SLOT_NAME_RE = /^หน้าจอ #\d+$/;
const DEFAULT_GEN_NAME_RE = /^(iPad|iPhone|Android|Windows PC|Mac|Linux|Browser) \([A-Z0-9-]{4,8}\)$/;
const GHOST_SLOT_TTL_MS = 60 * 1000;                  // 1 min offline for auto-slot ("หน้าจอ #2")
const GHOST_UNNAMED_TTL_MS = 60 * 1000;               // 1 min offline for unnamed preview/default screens
const GHOST_NAMED_TTL_MS = 14 * 24 * 60 * 60 * 1000;  // 14 days offline for custom-named real TVs

function isAutoDefaultName(name = '') {
  const s = String(name || '').trim();
  return !s || AUTO_SLOT_NAME_RE.test(s) || DEFAULT_GEN_NAME_RE.test(s);
}

class SyncEngine {
  constructor(store) {
    this.store = store;
    this.adminClients = new Set();
    this.screenClients = new Set();
    this._tickTimer = null;
    this._heartbeatTimer = null;
    this._pruneTimer = null;
  }

  start() {
    if (this._tickTimer) return;

    this._tickTimer = setInterval(() => this._tickGroups(), 400);
    this._tickTimer.unref();

    this._heartbeatTimer = setInterval(() => this._heartbeat(), 20000);
    this._heartbeatTimer.unref();

    this._pruneTimer = setInterval(() => this.pruneGhostScreens(), 30 * 1000);
    this._pruneTimer.unref();
    // Run an initial ghost-screen cleanup shortly after startup
    const bootPrune = setTimeout(() => this.pruneGhostScreens(), 3000);
    bootPrune.unref();
  }

  stop() {
    if (this._tickTimer) clearInterval(this._tickTimer);
    if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
    if (this._pruneTimer) clearInterval(this._pruneTimer);
    this._tickTimer = null;
    this._heartbeatTimer = null;
    this._pruneTimer = null;
  }

  _send(ws, obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(obj));
      } catch (err) {
        console.warn('[WS] Send error:', err.message);
      }
    }
  }

  _tickGroups() {
    try {
      const now = Date.now();
      const globalOverride = this.store.isGlobalBroadcastActive();

      for (const group of this.store.state.groups) {
        if (globalOverride && group.id !== 'default') continue;
        if (group.mode !== 'playing') continue;
        const enabled = this.store.getEffectiveEnabledItems(group);
        if (enabled.length === 0) continue;

        if (group.currentIndex >= enabled.length) {
          group.currentIndex = 0;
          group.itemStartedAt = now;
          this.broadcastGroupState(group.id, { cascadeGlobal: false });
          this.store.saveSoon();
          continue;
        }

        const currentItem = enabled[group.currentIndex];
        const durationMs = Math.max(2, Number(currentItem.durationSec) || 10) * 1000;
        const elapsedMs = now - (group.itemStartedAt || now);

        if (elapsedMs >= durationMs) {
          if (enabled.length > 1) {
            group.currentIndex = (group.currentIndex + 1) % enabled.length;
          }
          group.itemStartedAt = now;
          this.broadcastGroupState(group.id, { cascadeGlobal: false });
          this.store.saveSoon(1000);
        }
      }
    } catch (err) {
      console.error('[SyncEngine] _tickGroups error:', err);
    }
  }

  _heartbeat() {
    const all = [...this.screenClients, ...this.adminClients];
    let screenChanged = false;
    for (const ws of all) {
      if (ws._isAlive === false) {
        if (ws._role === 'screen') screenChanged = true;
        try {
          ws.terminate();
        } catch (_) {}
        continue;
      }
      ws._isAlive = false;
      try {
        ws.ping();
      } catch (_) {}
    }
    if (screenChanged) {
      this.broadcastScreensToAdmins();
    }
  }

  registerAdmin(ws) {
    ws._role = 'admin';
    ws._isAlive = true;
    this.adminClients.add(ws);

    ws.on('pong', () => {
      ws._isAlive = true;
    });

    ws.on('close', () => {
      this.adminClients.delete(ws);
    });

    this._send(ws, {
      type: 'ADMIN_SNAPSHOT',
      serverTime: Date.now(),
      settings: this.store.state.settings,
      groups: this.store.state.groups.map((g) => this._buildAdminGroupView(g)),
      screens: this.listScreens()
    });
  }

  registerScreen(ws, { screenId, requestedGroupId, explicitGroup = false, name, userAgent, ip, resolution }) {
    ws._role = 'screen';
    ws._isAlive = true;

    const existingRecord = this.store.state.screens[screenId];
    const existingGroupValid = Boolean(existingRecord?.groupId && this.store.getGroup(existingRecord.groupId));
    const requestedValid = Boolean(requestedGroupId && this.store.getGroup(requestedGroupId));
    const urlExplicitlySwitched =
      explicitGroup &&
      requestedValid &&
      existingRecord &&
      requestedGroupId !== existingRecord.groupId &&
      requestedGroupId !== existingRecord.initialUrlGroup;

    // Server-authoritative branch resolution:
    // 1) If staff explicitly navigated to a brand-new ?group= URL different from both current & initial URL -> switch to it
    // 2) If Admin previously assigned this screen -> ALWAYS preserve Admin's branch across TV reboots / power cycles
    // 3) If screen already has a valid saved branch -> ALWAYS preserve it (never drop back to 'default' on /screen reconnect)
    // 4) Otherwise honor requested group or fall back to 'default'
    let resolvedGroupId;
    let adminAssigned = Boolean(existingRecord?.adminAssigned);
    let initialUrlGroup = existingRecord?.initialUrlGroup || (explicitGroup && requestedValid ? requestedGroupId : null);

    if (urlExplicitlySwitched) {
      resolvedGroupId = requestedGroupId;
      adminAssigned = false;
      initialUrlGroup = requestedGroupId;
    } else if (adminAssigned && existingGroupValid) {
      resolvedGroupId = existingRecord.groupId;
    } else if (existingGroupValid) {
      resolvedGroupId = existingRecord.groupId;
      if (explicitGroup && requestedValid && !initialUrlGroup) {
        initialUrlGroup = requestedGroupId;
      }
    } else if (explicitGroup && requestedValid) {
      resolvedGroupId = requestedGroupId;
      initialUrlGroup = requestedGroupId;
    } else if (requestedValid) {
      resolvedGroupId = requestedGroupId;
    } else {
      resolvedGroupId = 'default';
    }

    const deviceType = detectDeviceType(userAgent);
    const resolvedName =
      (existingRecord && existingRecord.name) ||
      (name && name.trim()) ||
      `${deviceType} (${screenId.slice(0, 6).toUpperCase()})`;

    ws._meta = {
      screenId,
      groupId: resolvedGroupId,
      name: resolvedName,
      deviceType,
      resolution: resolution || existingRecord?.resolution || '-',
      ip: ip || '-',
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
      currentItemId: null
    };

    const isNewOrGroupChanged =
      !existingRecord ||
      existingRecord.groupId !== resolvedGroupId ||
      existingRecord.name !== resolvedName;

    this.store.state.screens[screenId] = {
      screenId,
      name: resolvedName,
      groupId: resolvedGroupId,
      adminAssigned,
      initialUrlGroup,
      deviceType,
      resolution: ws._meta.resolution,
      ip: ws._meta.ip,
      lastSeenAt: Date.now()
    };
    if (isNewOrGroupChanged) {
      this.store.saveNow();
    } else {
      this.store.saveSoon();
    }

    for (const other of this.screenClients) {
      if (other !== ws && other._meta?.screenId === screenId) {
        try {
          other.close(4000, 'Replaced by newer connection');
        } catch (_) {}
      }
    }

    this.screenClients.add(ws);

    // Auto-remove stale offline duplicate ghosts with the exact same name & deviceType
    this._dedupeOfflineGhosts(screenId, resolvedName, deviceType);

    ws.on('pong', () => {
      ws._isAlive = true;
      if (ws._meta) {
        ws._meta.lastSeenAt = Date.now();
        if (this.store.state.screens[screenId]) {
          this.store.state.screens[screenId].lastSeenAt = Date.now();
        }
      }
    });

    ws.on('message', (raw) => {
      this._handleScreenMessage(ws, raw);
    });

    ws.on('close', () => {
      this.screenClients.delete(ws);
      if (this.store.state.screens[screenId]) {
        this.store.state.screens[screenId].lastSeenAt = Date.now();
      }
      this.broadcastScreensToAdmins();
    });

    this._send(ws, {
      type: 'WELCOME',
      playerVersion: 'v14',
      serverTime: Date.now(),
      screen: {
        screenId,
        name: resolvedName,
        groupId: resolvedGroupId
      },
      group: this.store.getScreenGroupPayload(resolvedGroupId)
    });

    this.broadcastScreensToAdmins();
  }

  _handleScreenMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch (_) {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    const meta = ws._meta;
    if (!meta) return;
    meta.lastSeenAt = Date.now();

    if (msg.type === 'TIME_SYNC') {
      this._send(ws, {
        type: 'TIME_SYNC_ACK',
        clientTime: msg.clientTime,
        serverTime: Date.now()
      });
      return;
    }

    if (msg.type === 'HEARTBEAT') {
      if (typeof msg.resolution === 'string' && msg.resolution.length <= 32) {
        meta.resolution = msg.resolution;
      }
      if (typeof msg.currentItemId === 'string') {
        meta.currentItemId = msg.currentItemId;
      }
      if (typeof msg.deviceHint === 'string' && msg.deviceHint === 'iPad') {
        meta.deviceType = 'iPad';
      }
      if (this.store.state.screens[meta.screenId]) {
        const rec = this.store.state.screens[meta.screenId];
        rec.resolution = meta.resolution;
        rec.deviceType = meta.deviceType;
        rec.lastSeenAt = Date.now();
      }
      this._send(ws, { type: 'HEARTBEAT_ACK', serverTime: Date.now() });
      this.broadcastScreensToAdmins();
      return;
    }

    if (msg.type === 'SET_SELF_NAME' && typeof msg.name === 'string') {
      const cleaned = msg.name.trim().slice(0, 60);
      if (cleaned) {
        this.renameScreen(meta.screenId, cleaned);
      }
    }
  }

  _buildAdminGroupView(group) {
    const effective = this.store.getEffectiveEnabledItems(group);
    const safeIndex = effective.length > 0 ? group.currentIndex % effective.length : 0;

    return {
      ...group,
      isGlobal: group.id === 'default',
      effectiveItems: effective,
      enabledCount: effective.length,
      activeItemId: effective[safeIndex]?.id || null
    };
  }

  listScreens() {
    const onlineMap = new Map();
    for (const ws of this.screenClients) {
      if (ws.readyState === WebSocket.OPEN && ws._meta) {
        onlineMap.set(ws._meta.screenId, ws._meta);
      }
    }

    const result = [];
    for (const rec of Object.values(this.store.state.screens)) {
      const live = onlineMap.get(rec.screenId);
      result.push({
        screenId: rec.screenId,
        name: live?.name || rec.name,
        groupId: live?.groupId || rec.groupId,
        deviceType: live?.deviceType || rec.deviceType || 'Browser',
        resolution: live?.resolution || rec.resolution || '-',
        ip: live?.ip || rec.ip || '-',
        online: Boolean(live),
        connectedAt: live?.connectedAt || null,
        lastSeenAt: live?.lastSeenAt || rec.lastSeenAt || null,
        currentItemId: live?.currentItemId || null
      });
    }

    result.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
    });
    return result;
  }

  /**
   * Broadcasts updated playback state to screens in groupId (and admins).
   * - When Global Master Broadcast is active and groupId === 'default', sends Main ads to EVERY connected screen!
   * - When Global Master Broadcast is OFF, sends each screen its own branch (or Main fallback if branch is empty).
   */
  broadcastGroupState(groupId, { cascadeGlobal = true, forceResync = false } = {}) {
    const group = this.store.getGroup(groupId);
    if (!group) return;

    const now = Date.now();

    // Auto-disable Global Master Broadcast if the last Main Ad was deleted or hidden
    if (groupId === 'default' && this.store.state.settings.globalBroadcastAll && !this.store.isGlobalBroadcastActive()) {
      this.setGlobalBroadcastAll(false);
      return;
    }

    const globalActive = this.store.isGlobalBroadcastActive();

    if (globalActive && groupId === 'default') {
      for (const ws of this.screenClients) {
        if (!ws._meta) continue;
        this._send(ws, {
          type: 'STATE',
          serverTime: now,
          forceResync: Boolean(forceResync),
          group: this.store.getScreenGroupPayload(ws._meta.groupId)
        });
      }
      this.broadcastGroupToAdmins(group);
      if (cascadeGlobal) {
        for (const branch of this.store.state.groups) {
          if (branch.id === 'default') continue;
          this.broadcastGroupToAdmins(branch);
        }
      }
      return;
    }

    if (globalActive && groupId !== 'default') {
      this.broadcastGroupToAdmins(group);
      return;
    }

    if (groupId === 'default') {
      // Send to screens on 'default' AND any empty branch currently falling back to Main Ads
      for (const ws of this.screenClients) {
        if (!ws._meta) continue;
        const assigned = this.store.getGroup(ws._meta.groupId);
        const isDefaultOrEmptyFallback =
          ws._meta.groupId === 'default' ||
          !assigned ||
          this.store.getOwnEnabledItems(assigned).length === 0;
        if (isDefaultOrEmptyFallback) {
          this._send(ws, {
            type: 'STATE',
            serverTime: now,
            forceResync: Boolean(forceResync),
            group: this.store.getScreenGroupPayload(ws._meta.groupId)
          });
        }
      }
      this.broadcastGroupToAdmins(group);

      if (cascadeGlobal) {
        for (const branch of this.store.state.groups) {
          if (branch.id === 'default') continue;
          this.broadcastGroupState(branch.id, { cascadeGlobal: false, forceResync });
        }
      }
      return;
    }

    // Specific branch broadcast (uses getScreenGroupPayload so an empty branch gracefully falls back to Main)
    const branchPayload = this.store.getScreenGroupPayload(groupId);
    for (const ws of this.screenClients) {
      if (ws._meta?.groupId === groupId && branchPayload) {
        this._send(ws, {
          type: 'STATE',
          serverTime: now,
          forceResync: Boolean(forceResync),
          group: branchPayload
        });
      }
    }

    this.broadcastGroupToAdmins(group);
  }

  broadcastSettingsToAdmins() {
    const adminMsg = {
      type: 'SETTINGS_UPDATED',
      serverTime: Date.now(),
      settings: this.store.state.settings
    };
    for (const ws of this.adminClients) {
      this._send(ws, adminMsg);
    }
  }

  setGlobalBroadcastAll(enabled, { resetTimer = true } = {}) {
    const next = Boolean(enabled);
    const now = Date.now();
    this.store.state.settings.globalBroadcastAll = next;

    if (next) {
      const globalGroup = this.store.getGlobalGroup();
      if (globalGroup) {
        globalGroup.mode = 'playing';
        if (resetTimer) {
          globalGroup.itemStartedAt = now;
          globalGroup.pausedElapsedMs = 0;
        }
        globalGroup.updatedAt = now;
      }
      this.store.saveNow();
      this.broadcastSettingsToAdmins();
      this.broadcastGroupState('default', { cascadeGlobal: true, forceResync: true });
    } else {
      this.store.saveNow();
      this.broadcastSettingsToAdmins();
      // Immediately return every connected screen to its own assigned branch
      for (const ws of this.screenClients) {
        if (!ws._meta) continue;
        const grpPayload = this.store.getScreenGroupPayload(ws._meta.groupId);
        if (grpPayload) {
          this._send(ws, {
            type: 'STATE',
            serverTime: now,
            forceResync: true,
            group: grpPayload
          });
        }
      }
      this.broadcastAllGroupsToAdmins();
    }
    return next;
  }

  broadcastGroupToAdmins(group) {
    const adminMsg = {
      type: 'GROUP_UPDATED',
      serverTime: Date.now(),
      group: this._buildAdminGroupView(group)
    };
    for (const ws of this.adminClients) {
      this._send(ws, adminMsg);
    }
  }

  broadcastAllGroupsToAdmins() {
    const adminMsg = {
      type: 'GROUPS_LIST',
      serverTime: Date.now(),
      groups: this.store.state.groups.map((g) => this._buildAdminGroupView(g))
    };
    for (const ws of this.adminClients) {
      this._send(ws, adminMsg);
    }
  }

  broadcastScreensToAdmins() {
    const adminMsg = {
      type: 'SCREENS_UPDATED',
      serverTime: Date.now(),
      screens: this.listScreens()
    };
    for (const ws of this.adminClients) {
      this._send(ws, adminMsg);
    }
  }

  // --- Playback Controls ---
  jumpToItem(groupId, itemIdOrIndex) {
    const group = this.store.getGroup(groupId);
    if (!group) return false;
    const enabled = this.store.getEffectiveEnabledItems(group);
    if (enabled.length === 0) return false;

    let targetIndex = 0;
    if (typeof itemIdOrIndex === 'number') {
      targetIndex = ((itemIdOrIndex % enabled.length) + enabled.length) % enabled.length;
    } else {
      const idx = enabled.findIndex((it) => it.id === itemIdOrIndex);
      if (idx === -1) return false;
      targetIndex = idx;
    }

    const now = Date.now();
    group.currentIndex = targetIndex;
    group.itemStartedAt = now;
    group.pausedElapsedMs = 0;
    group.mode = 'playing';
    group.updatedAt = now;

    // Playing from Main ('default') activates Global Broadcast so EVERY screen switches & stays synced!
    if (groupId === 'default') {
      const turnedOn = !this.store.state.settings.globalBroadcastAll;
      this.store.state.settings.globalBroadcastAll = true;
      this.store.saveSoon();
      if (turnedOn) this.broadcastSettingsToAdmins();
      this.broadcastGroupState('default', { cascadeGlobal: true, forceResync: true });
      return true;
    }

    // Playing inside a specific branch automatically exits Global Broadcast so branch screens switch immediately!
    if (this.store.state.settings.globalBroadcastAll) {
      this.store.saveSoon();
      this.setGlobalBroadcastAll(false);
      return true;
    }

    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: false, forceResync: true });
    return true;
  }

  stepGroup(groupId, delta) {
    const group = this.store.getGroup(groupId);
    if (!group) return false;
    const enabled = this.store.getEffectiveEnabledItems(group);
    if (enabled.length === 0) return false;

    const now = Date.now();
    const nextIdx = ((group.currentIndex + delta) % enabled.length + enabled.length) % enabled.length;
    group.currentIndex = nextIdx;
    group.itemStartedAt = now;
    group.pausedElapsedMs = 0;
    group.updatedAt = now;

    if (groupId === 'default') {
      const turnedOn = !this.store.state.settings.globalBroadcastAll;
      this.store.state.settings.globalBroadcastAll = true;
      this.store.saveSoon();
      if (turnedOn) this.broadcastSettingsToAdmins();
      this.broadcastGroupState('default', { cascadeGlobal: true, forceResync: true });
      return true;
    }

    if (this.store.state.settings.globalBroadcastAll) {
      this.store.saveSoon();
      this.setGlobalBroadcastAll(false);
      return true;
    }

    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: false, forceResync: true });
    return true;
  }

  setGroupMode(groupId, mode) {
    const group = this.store.getGroup(groupId);
    if (!group) return false;
    const now = Date.now();

    const applyMode = (g) => {
      if (mode === 'paused' && g.mode !== 'paused') {
        g.pausedElapsedMs = Math.max(0, now - (g.itemStartedAt || now));
        g.mode = 'paused';
      } else if (mode === 'playing' && g.mode !== 'playing') {
        const resumeOffset = Number.isFinite(g.pausedElapsedMs) ? g.pausedElapsedMs : 0;
        g.itemStartedAt = now - resumeOffset;
        g.pausedElapsedMs = 0;
        g.mode = 'playing';
      }
      g.updatedAt = now;
    };

    applyMode(group);

    if (groupId === 'default') {
      for (const branch of this.store.state.groups) {
        if (branch.id === 'default') continue;
        applyMode(branch);
      }
      this.store.saveSoon();
      this.broadcastGroupState('default', { cascadeGlobal: true });
      return true;
    }

    if (this.store.state.settings.globalBroadcastAll) {
      this.store.saveSoon();
      this.setGlobalBroadcastAll(false);
      return true;
    }

    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: false });
    return true;
  }

  forceResyncGroup(groupId) {
    const group = this.store.getGroup(groupId);
    if (!group) return false;
    const now = Date.now();
    const enabled = this.store.getEffectiveEnabledItems(group);
    const safeIdx = enabled.length > 0 ? group.currentIndex % enabled.length : 0;

    group.currentIndex = safeIdx;
    group.itemStartedAt = now;
    group.pausedElapsedMs = 0;
    group.updatedAt = now;

    if (groupId === 'default') {
      const turnedOn = !this.store.state.settings.globalBroadcastAll;
      this.store.state.settings.globalBroadcastAll = true;
      this.store.saveSoon();
      if (turnedOn) this.broadcastSettingsToAdmins();
      this.broadcastGroupState('default', { cascadeGlobal: true, forceResync: true });
      return true;
    }

    if (this.store.state.settings.globalBroadcastAll) {
      this.store.saveSoon();
      this.setGlobalBroadcastAll(false);
      return true;
    }

    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: false, forceResync: true });
    return true;
  }

  reloadGroup(groupId) {
    for (const ws of this.screenClients) {
      if (groupId === 'default' || ws._meta?.groupId === groupId) {
        this._send(ws, { type: 'RELOAD', reason: 'admin_group_reload' });
      }
    }
  }

  reloadScreen(screenId) {
    for (const ws of this.screenClients) {
      if (ws._meta?.screenId === screenId) {
        this._send(ws, { type: 'RELOAD', reason: 'admin_screen_reload' });
      }
    }
  }

  renameScreen(screenId, name) {
    const rec = this.store.state.screens[screenId];
    if (!rec) return false;
    rec.name = name;
    for (const ws of this.screenClients) {
      if (ws._meta?.screenId === screenId) {
        ws._meta.name = name;
        this._send(ws, { type: 'SCREEN_META', name, groupId: ws._meta.groupId });
      }
    }
    this.store.saveNow();
    this.broadcastScreensToAdmins();
    return true;
  }

  reassignScreen(screenId, newGroupId) {
    const rec = this.store.state.screens[screenId];
    const targetGroup = this.store.getGroup(newGroupId);
    if (!rec || !targetGroup) return false;

    rec.groupId = newGroupId;
    rec.adminAssigned = true;
    const now = Date.now();
    const payload = this.store.getScreenGroupPayload(newGroupId);
    for (const ws of this.screenClients) {
      if (ws._meta?.screenId === screenId) {
        ws._meta.groupId = newGroupId;
        this._send(ws, {
          type: 'SCREEN_META',
          name: ws._meta.name,
          groupId: newGroupId
        });
        if (payload) {
          this._send(ws, {
            type: 'STATE',
            serverTime: now,
            forceResync: true,
            group: payload
          });
        }
      }
    }
    this.store.saveNow();
    this.broadcastScreensToAdmins();
    return true;
  }

  removeScreenRecord(screenId) {
    if (!this.store.state.screens[screenId]) return false;
    delete this.store.state.screens[screenId];
    for (const ws of this.screenClients) {
      if (ws._meta?.screenId === screenId) {
        try {
          ws.close(4001, 'Removed by admin');
        } catch (_) {}
      }
    }
    this.store.saveNow();
    this.broadcastScreensToAdmins();
    return true;
  }

  _getOnlineScreenIds() {
    const ids = new Set();
    for (const ws of this.screenClients) {
      if (ws.readyState === WebSocket.OPEN && ws._meta?.screenId) {
        ids.add(ws._meta.screenId);
      }
    }
    return ids;
  }

  _dedupeOfflineGhosts(activeScreenId, activeName, activeDeviceType) {
    const onlineIds = this._getOnlineScreenIds();
    const now = Date.now();
    let removed = 0;

    for (const [id, rec] of Object.entries(this.store.state.screens)) {
      if (id === activeScreenId || onlineIds.has(id)) continue;
      const sameIdentityGhost =
        rec &&
        rec.name === activeName &&
        rec.deviceType === activeDeviceType;
      const staleAutoSlot =
        rec &&
        AUTO_SLOT_NAME_RE.test(String(rec.name || '').trim()) &&
        now - Number(rec.lastSeenAt || 0) >= GHOST_SLOT_TTL_MS;

      if (sameIdentityGhost || staleAutoSlot) {
        delete this.store.state.screens[id];
        removed += 1;
      }
    }
    if (removed > 0) {
      this.store.saveNow();
    }
    return removed;
  }

  pruneGhostScreens(now = Date.now()) {
    const onlineIds = this._getOnlineScreenIds();
    let removed = 0;

    // 1. Remove offline duplicates that share exact (name + deviceType) with a newer/online record
    const grouped = new Map();
    for (const rec of Object.values(this.store.state.screens)) {
      if (!rec || !rec.screenId) continue;
      const key = `${rec.deviceType || ''}|${rec.name || ''}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(rec);
    }
    for (const list of grouped.values()) {
      if (list.length <= 1) continue;
      list.sort((a, b) => {
        const aOn = onlineIds.has(a.screenId) ? 1 : 0;
        const bOn = onlineIds.has(b.screenId) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return Number(b.lastSeenAt || 0) - Number(a.lastSeenAt || 0);
      });
      for (let i = 1; i < list.length; i += 1) {
        const dup = list[i];
        if (!onlineIds.has(dup.screenId)) {
          delete this.store.state.screens[dup.screenId];
          removed += 1;
        }
      }
    }

    // 2. Auto-expire offline screens by smart TTL (unnamed ghosts: 2h, auto-slot: 10m, named real TVs: 14d)
    for (const [id, rec] of Object.entries(this.store.state.screens)) {
      if (onlineIds.has(id)) continue;
      const offlineMs = now - Number(rec?.lastSeenAt || 0);
      const name = String(rec?.name || '').trim();
      const ttl = AUTO_SLOT_NAME_RE.test(name)
        ? GHOST_SLOT_TTL_MS
        : isAutoDefaultName(name)
          ? GHOST_UNNAMED_TTL_MS
          : GHOST_NAMED_TTL_MS;
      if (offlineMs >= ttl) {
        delete this.store.state.screens[id];
        removed += 1;
      }
    }

    if (removed > 0) {
      this.store.saveNow();
      this.broadcastScreensToAdmins();
    }
    return removed;
  }

  purgeOfflineScreens() {
    const onlineIds = this._getOnlineScreenIds();
    let removed = 0;
    for (const id of Object.keys(this.store.state.screens)) {
      if (!onlineIds.has(id)) {
        delete this.store.state.screens[id];
        removed += 1;
      }
    }
    if (removed > 0) {
      this.store.saveNow();
      this.broadcastScreensToAdmins();
    }
    return removed;
  }
}

module.exports = { SyncEngine };
