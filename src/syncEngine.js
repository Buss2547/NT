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

class SyncEngine {
  constructor(store) {
    this.store = store;
    this.adminClients = new Set();
    this.screenClients = new Set();
    this._tickTimer = null;
    this._heartbeatTimer = null;
  }

  start() {
    if (this._tickTimer) return;

    this._tickTimer = setInterval(() => this._tickGroups(), 400);
    this._tickTimer.unref();

    this._heartbeatTimer = setInterval(() => this._heartbeat(), 20000);
    this._heartbeatTimer.unref();
  }

  stop() {
    if (this._tickTimer) clearInterval(this._tickTimer);
    if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
    this._tickTimer = null;
    this._heartbeatTimer = null;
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
    const now = Date.now();
    for (const group of this.store.state.groups) {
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
        // Normal playback timer advances each group independently (no forced cascade on every slide tick)
        this.broadcastGroupState(group.id, { cascadeGlobal: false });
        this.store.saveSoon(1000);
      }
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
      groups: this.store.state.groups.map((g) => this._buildAdminGroupView(g)),
      screens: this.listScreens()
    });
  }

  registerScreen(ws, { screenId, requestedGroupId, explicitGroup = false, name, userAgent, ip, resolution }) {
    ws._role = 'screen';
    ws._isAlive = true;

    const existingRecord = this.store.state.screens[screenId];
    const requestedValid = Boolean(requestedGroupId && this.store.getGroup(requestedGroupId));
    const urlChangedFromInitial =
      explicitGroup &&
      requestedValid &&
      existingRecord?.initialUrlGroup &&
      requestedGroupId !== existingRecord.initialUrlGroup;

    // Honor Admin's remote branch reassignment across TV reboots unless the TV's URL explicitly changed to a new branch
    let resolvedGroupId;
    let adminAssigned = Boolean(existingRecord?.adminAssigned);
    let initialUrlGroup = existingRecord?.initialUrlGroup || (explicitGroup && requestedValid ? requestedGroupId : null);

    if (urlChangedFromInitial) {
      resolvedGroupId = requestedGroupId;
      adminAssigned = false;
      initialUrlGroup = requestedGroupId;
    } else if (adminAssigned && existingRecord?.groupId && this.store.getGroup(existingRecord.groupId)) {
      resolvedGroupId = existingRecord.groupId;
    } else if (explicitGroup && requestedValid) {
      resolvedGroupId = requestedGroupId;
      initialUrlGroup = requestedGroupId;
    } else if (requestedGroupId && requestedGroupId !== 'default' && requestedValid) {
      resolvedGroupId = requestedGroupId;
    } else if (existingRecord?.groupId && this.store.getGroup(existingRecord.groupId)) {
      resolvedGroupId = existingRecord.groupId;
    } else {
      resolvedGroupId = requestedValid ? requestedGroupId : 'default';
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
    this.store.saveSoon();

    for (const other of this.screenClients) {
      if (other !== ws && other._meta?.screenId === screenId) {
        try {
          other.close(4000, 'Replaced by newer connection');
        } catch (_) {}
      }
    }

    this.screenClients.add(ws);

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

    const group = this.store.getGroup(resolvedGroupId);
    this._send(ws, {
      type: 'WELCOME',
      playerVersion: 'v10',
      serverTime: Date.now(),
      screen: {
        screenId,
        name: resolvedName,
        groupId: resolvedGroupId
      },
      group: group ? this.store.getSafeGroupPayload(group) : null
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
    const globalGroup = this.store.getGlobalGroup();
    const inheritedGlobalItems =
      group.id !== 'default' && group.includeGlobal !== false && globalGroup
        ? this.store.getOwnEnabledItems(globalGroup)
        : [];

    return {
      ...group,
      isGlobal: group.id === 'default',
      includeGlobal: group.id === 'default' ? true : group.includeGlobal !== false,
      effectiveItems: effective,
      inheritedGlobalItems,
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
   * When cascadeGlobal=true and groupId==='default', also fans out the updated
   * merged playlist to every branch that includes main ads!
   */
  broadcastGroupState(groupId, { cascadeGlobal = true } = {}) {
    const group = this.store.getGroup(groupId);
    if (!group) return;

    const now = Date.now();
    const payload = {
      type: 'STATE',
      serverTime: now,
      group: this.store.getSafeGroupPayload(group)
    };

    for (const ws of this.screenClients) {
      if (ws._meta?.groupId === groupId) {
        this._send(ws, payload);
      }
    }

    this.broadcastGroupToAdmins(group);

    // Fan out main-ad changes to every branch that inherits global ads
    if (cascadeGlobal && groupId === 'default') {
      for (const branch of this.store.state.groups) {
        if (branch.id === 'default' || branch.includeGlobal === false) continue;
        const eff = this.store.getEffectiveEnabledItems(branch);
        if (branch.currentIndex >= eff.length) {
          branch.currentIndex = 0;
          branch.itemStartedAt = now;
        }
        this.broadcastGroupState(branch.id, { cascadeGlobal: false });
      }
    }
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
    let targetItemId = null;
    if (typeof itemIdOrIndex === 'number') {
      targetIndex = ((itemIdOrIndex % enabled.length) + enabled.length) % enabled.length;
      targetItemId = enabled[targetIndex]?.id || null;
    } else {
      const idx = enabled.findIndex((it) => it.id === itemIdOrIndex);
      if (idx === -1) return false;
      targetIndex = idx;
      targetItemId = enabled[idx].id;
    }

    const now = Date.now();
    group.currentIndex = targetIndex;
    group.itemStartedAt = now;
    group.pausedElapsedMs = 0;
    group.updatedAt = now;

    // If playing a Main Ad immediately from 'default', jump EVERY branch that includes main ads simultaneously!
    if (groupId === 'default' && targetItemId) {
      for (const branch of this.store.state.groups) {
        if (branch.id === 'default' || branch.includeGlobal === false) continue;
        const bEff = this.store.getEffectiveEnabledItems(branch);
        const bIdx = bEff.findIndex((it) => it.id === targetItemId);
        if (bIdx !== -1) {
          branch.currentIndex = bIdx;
          branch.itemStartedAt = now;
          branch.pausedElapsedMs = 0;
          branch.updatedAt = now;
        }
      }
    }

    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: groupId === 'default' });
    return true;
  }

  stepGroup(groupId, delta) {
    const group = this.store.getGroup(groupId);
    if (!group) return false;
    const enabled = this.store.getEffectiveEnabledItems(group);
    if (enabled.length === 0) return false;

    const nextIdx = ((group.currentIndex + delta) % enabled.length + enabled.length) % enabled.length;
    group.currentIndex = nextIdx;
    group.itemStartedAt = Date.now();
    group.pausedElapsedMs = 0;
    group.updatedAt = Date.now();
    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: false });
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
    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: false });
    return true;
  }

  forceResyncGroup(groupId) {
    const group = this.store.getGroup(groupId);
    if (!group) return false;
    const now = Date.now();
    group.itemStartedAt = now;
    group.updatedAt = now;

    // Resyncing from 'default' resyncs every branch inheriting main ads to slide 0 together!
    if (groupId === 'default') {
      for (const branch of this.store.state.groups) {
        if (branch.id === 'default' || branch.includeGlobal === false) continue;
        branch.currentIndex = 0;
        branch.itemStartedAt = now;
        branch.updatedAt = now;
      }
    }

    this.store.saveSoon();
    this.broadcastGroupState(groupId, { cascadeGlobal: groupId === 'default' });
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
    this.store.saveSoon();
    this.broadcastScreensToAdmins();
    return true;
  }

  reassignScreen(screenId, newGroupId) {
    const rec = this.store.state.screens[screenId];
    const targetGroup = this.store.getGroup(newGroupId);
    if (!rec || !targetGroup) return false;

    rec.groupId = newGroupId;
    rec.adminAssigned = true;
    for (const ws of this.screenClients) {
      if (ws._meta?.screenId === screenId) {
        ws._meta.groupId = newGroupId;
        this._send(ws, {
          type: 'SCREEN_META',
          name: ws._meta.name,
          groupId: newGroupId
        });
        this._send(ws, {
          type: 'STATE',
          serverTime: Date.now(),
          group: this.store.getSafeGroupPayload(targetGroup)
        });
      }
    }
    this.store.saveSoon();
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
    this.store.saveSoon();
    this.broadcastScreensToAdmins();
    return true;
  }
}

module.exports = { SyncEngine };
