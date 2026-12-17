'use strict';

const crypto = require('crypto');

const COOKIE_NAME = 'ad_signage_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isAuthDisabled() {
  const val = String(process.env.DISABLE_AUTH || '').trim().toLowerCase();
  return val === '1' || val === 'true' || val === 'yes';
}

// Simple in-memory login rate limiter (per IP)
const loginAttempts = new Map();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000; // 15 min

function cleanupRateLimiter() {
  const now = Date.now();
  for (const [ip, entry] of loginAttempts.entries()) {
    if (now > entry.resetAt) {
      loginAttempts.delete(ip);
    }
  }
}
setInterval(cleanupRateLimiter, 5 * 60 * 1000).unref();

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, remaining: MAX_ATTEMPTS };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, remaining: MAX_ATTEMPTS - entry.count };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch (_) {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function signToken(payloadObj, secret) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function createSessionCookie(res, req, username, secret, minIat = 0) {
  const now = Math.max(Date.now(), Number(minIat) || 0);
  const token = signToken(
    {
      sub: username,
      iat: now,
      exp: now + SESSION_TTL_MS
    },
    secret
  );

  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (isHttps) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

function getAuthenticatedAdmin(req, store) {
  if (isAuthDisabled()) {
    const now = Date.now();
    return {
      sub: store.state.auth.username || 'admin',
      iat: now,
      exp: now + SESSION_TTL_MS,
      bypass: true
    };
  }
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[COOKIE_NAME];
  const payload = verifyToken(token, store.state.auth.sessionSecret);
  if (!payload || payload.sub !== store.state.auth.username) {
    return null;
  }
  // Invalidate tokens minted before last password change/reset immediately
  if (payload.iat < (store.state.auth.updatedAt || 0)) {
    return null;
  }
  return payload;
}

function requireAdminApi(store) {
  return (req, res, next) => {
    const admin = getAuthenticatedAdmin(req, store);
    if (!admin) {
      return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบผู้ดูแลก่อนใช้งาน' });
    }
    req.admin = admin;
    next();
  };
}

function requireAdminPage(store) {
  return (req, res, next) => {
    const admin = getAuthenticatedAdmin(req, store);
    if (!admin) {
      return res.redirect('/login');
    }
    req.admin = admin;
    next();
  };
}

function verifyScreenKey(reqOrUrlParams, store) {
  const configured = (store.state.settings.screenAccessKey || '').trim();
  if (!configured) return true;
  const provided = typeof reqOrUrlParams === 'string'
    ? reqOrUrlParams
    : (reqOrUrlParams.query?.key || reqOrUrlParams.headers?.['x-screen-key'] || '');
  if (!provided) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  COOKIE_NAME,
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
};
