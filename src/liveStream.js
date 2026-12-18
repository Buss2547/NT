'use strict';

const http = require('http');
const https = require('https');

const GO2RTC_URL = (process.env.GO2RTC_URL || 'http://go2rtc:1984').replace(/\/+$/, '');

function extractYouTubeVideoId(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch (_) {
    return null;
  }
  const host = u.hostname.replace(/^www\./i, '').toLowerCase();
  let id = null;

  if (host === 'youtu.be') {
    id = u.pathname.replace(/^\/+/, '').split('/')[0];
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') {
      id = u.searchParams.get('v');
    } else {
      const m = u.pathname.match(/^\/(?:live|embed|shorts|v)\/([A-Za-z0-9_-]{11})/);
      if (m) id = m[1];
    }
  }

  if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) {
    return id;
  }
  return null;
}

function maskStreamUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const u = new URL(rawUrl);
    if (u.username || u.password) {
      u.username = '***';
      u.password = '';
      return u.toString();
    }
    return rawUrl;
  } catch (_) {
    return rawUrl.replace(/\/\/[^/@]+@/, '//***@');
  }
}

function parseLiveStreamInput(rawInput, options = {}) {
  const rawUrl = String(rawInput || '').trim();
  if (!rawUrl) {
    throw new Error('กรุณากรอกลิงก์ถ่ายทอดสด หรือลิงก์กล้อง rtsp://');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch (_) {
    throw new Error('รูปแบบลิงก์ไม่ถูกต้อง กรุณาตรวจสอบให้ขึ้นต้นด้วย rtsp://, http:// หรือ https://');
  }

  const proto = parsedUrl.protocol.toLowerCase();
  const transcodeH264 = Boolean(options.transcodeH264);

  if (proto === 'rtsp:' || proto === 'rtsps:') {
    return {
      streamKind: 'rtsp',
      sourceUrl: rawUrl,
      displayUrl: maskStreamUrl(rawUrl),
      transcodeH264
    };
  }

  if (proto !== 'http:' && proto !== 'https:') {
    throw new Error('รองรับเฉพาะลิงก์ rtsp://, rtsps://, http:// หรือ https:// เท่านั้น');
  }

  const ytId = extractYouTubeVideoId(rawUrl);
  if (ytId) {
    return {
      streamKind: 'youtube',
      sourceUrl: rawUrl,
      displayUrl: rawUrl,
      videoId: ytId,
      playUrl: `https://www.youtube.com/embed/${ytId}?autoplay=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&cc_load_policy=0&rel=0&modestbranding=1&playsinline=1&loop=1&playlist=${ytId}&enablejsapi=1&vq=hd1080&hd=1`,
      transcodeH264: false
    };
  }

  const lower = rawUrl.toLowerCase();
  if (options.forceKind === 'hls' || /\.m3u8(\?|#|$)/i.test(lower)) {
    return {
      streamKind: 'hls',
      sourceUrl: rawUrl,
      displayUrl: maskStreamUrl(rawUrl),
      playUrl: rawUrl,
      transcodeH264: false
    };
  }

  if (
    options.forceKind === 'mjpeg' ||
    /(\.mjpg|\.mjpeg|mjpeg|videostream\.cgi|nphmotionjpeg|axis-cgi\/mjpg)/i.test(lower)
  ) {
    return {
      streamKind: 'mjpeg',
      sourceUrl: rawUrl,
      displayUrl: maskStreamUrl(rawUrl),
      playUrl: rawUrl,
      transcodeH264: false
    };
  }

  return {
    streamKind: 'iframe',
    sourceUrl: rawUrl,
    displayUrl: maskStreamUrl(rawUrl),
    playUrl: rawUrl,
    transcodeH264: false
  };
}

function buildGo2RtcSrc(sourceUrl, transcodeH264) {
  if (transcodeH264) {
    // High-clarity H.264 transcoding (CRF 20, up to 6 Mbps) for H.265 / non-AAC cameras
    return `ffmpeg:${sourceUrl}#video=h264#raw=-crf 20 -maxrate 6000k -bufsize 12000k#audio=aac`;
  }
  return sourceUrl;
}

function go2RtcRequest(method, pathAndQuery, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(pathAndQuery, `${GO2RTC_URL}/`);
    } catch (err) {
      return reject(err);
    }

    const client = target.protocol === 'https:' ? https : http;
    const req = client.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method,
        timeout: timeoutMs
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('go2rtc request timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

class Go2RtcBridge {
  constructor() {
    this._registered = new Map(); // streamKey -> src
  }

  async registerStream(streamKey, sourceUrl, transcodeH264 = false) {
    if (!streamKey || !sourceUrl) return false;
    const src = buildGo2RtcSrc(sourceUrl, transcodeH264);
    const qs = `name=${encodeURIComponent(streamKey)}&src=${encodeURIComponent(src)}`;
    try {
      const resp = await go2RtcRequest('PUT', `/api/streams?${qs}`, 5000);
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        this._registered.set(streamKey, src);
        return true;
      }
      console.warn(`[go2rtc] PUT stream ${streamKey} returned ${resp.statusCode}: ${resp.body}`);
      return false;
    } catch (err) {
      console.warn(`[go2rtc] Failed to register stream ${streamKey}:`, err.message);
      return false;
    }
  }

  async ensureRegistered(streamKey, sourceUrl, transcodeH264 = false) {
    if (!streamKey || !sourceUrl) return false;
    const expectedSrc = buildGo2RtcSrc(sourceUrl, transcodeH264);
    if (this._registered.get(streamKey) === expectedSrc) {
      return true;
    }
    return this.registerStream(streamKey, sourceUrl, transcodeH264);
  }

  async removeStream(streamKey) {
    if (!streamKey) return;
    this._registered.delete(streamKey);
    try {
      await go2RtcRequest('DELETE', `/api/streams?src=${encodeURIComponent(streamKey)}`, 3000);
    } catch (err) {
      console.warn(`[go2rtc] Failed to remove stream ${streamKey}:`, err.message);
    }
  }

  async syncAllFromStore(store) {
    const rtspItems = [];
    for (const g of store.state.groups || []) {
      for (const it of g.items || []) {
        if (it.type === 'livestream' && it.streamKind === 'rtsp' && it.streamKey && it.sourceUrl) {
          rtspItems.push(it);
        }
      }
    }
    if (rtspItems.length === 0) return;

    let okCount = 0;
    for (const it of rtspItems) {
      const ok = await this.registerStream(it.streamKey, it.sourceUrl, Boolean(it.transcodeH264));
      if (ok) okCount += 1;
    }
    console.log(`[go2rtc] Synced ${okCount}/${rtspItems.length} RTSP stream(s)`);
  }

  async checkHealth() {
    try {
      const resp = await go2RtcRequest('GET', '/api/streams', 2000);
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        let count = 0;
        try {
          const parsed = JSON.parse(resp.body || '{}');
          count = Object.keys(parsed).length;
        } catch (_) {}
        return { available: true, activeCount: count };
      }
      return { available: false, activeCount: 0 };
    } catch (_) {
      return { available: false, activeCount: 0 };
    }
  }

  proxyStream(req, res, upstreamPathAndQuery, options = {}) {
    let target;
    try {
      target = new URL(upstreamPathAndQuery, `${GO2RTC_URL}/`);
    } catch (_) {
      return res.status(400).json({ error: 'Invalid stream target' });
    }

    const client = target.protocol === 'https:' ? https : http;
    const isPlaylist = Boolean(options.rewriteHlsPrefix);

    const upstreamReq = client.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        headers: {
          'User-Agent': req.headers['user-agent'] || 'AdScreen-Proxy'
        }
      },
      (upstreamRes) => {
        const status = upstreamRes.statusCode || 502;
        if (status >= 400) {
          this._registered.delete(options.streamKey);
        }

        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('X-Accel-Buffering', 'no');

        if (isPlaylist && status >= 200 && status < 300) {
          const chunks = [];
          upstreamRes.on('data', (c) => chunks.push(c));
          upstreamRes.on('end', () => {
            if (res.writableEnded) return;
            let text = Buffer.concat(chunks).toString('utf8');
            const prefix = options.rewriteHlsPrefix;
            const keySuffix = options.screenKey ? `key=${encodeURIComponent(options.screenKey)}` : '';

            // Rewrite relative/api HLS sub-paths cleanly under our screen-protected route
            text = text
              .split(/\r?\n/)
              .map((line) => {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) {
                  // Handle #EXT-X-MAP:URI="hls/init.mp4?..."
                  if (trimmed.includes('URI="')) {
                    return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
                      let nextUri = uri.replace(/^\/?api\/hls\//, `${prefix}/`).replace(/^hls\//, `${prefix}/`);
                      if (keySuffix && !nextUri.includes('key=')) {
                        nextUri += (nextUri.includes('?') ? '&' : '?') + keySuffix;
                      }
                      return `URI="${nextUri}"`;
                    });
                  }
                  return line;
                }
                let nextLine = trimmed
                  .replace(/^\/?api\/hls\//, `${prefix}/`)
                  .replace(/^hls\//, `${prefix}/`);
                if (!nextLine.startsWith('/') && !/^https?:\/\//i.test(nextLine)) {
                  nextLine = `${prefix}/${nextLine}`;
                }
                if (keySuffix && !nextLine.includes('key=')) {
                  nextLine += (nextLine.includes('?') ? '&' : '?') + keySuffix;
                }
                return nextLine;
              })
              .join('\n');

            res.status(status);
            res.setHeader('Content-Type', upstreamRes.headers['content-type'] || 'application/vnd.apple.mpegurl');
            res.send(text);
          });
          return;
        }

        res.status(status);
        const passHeaders = ['content-type', 'content-length', 'accept-ranges'];
        for (const h of passHeaders) {
          if (upstreamRes.headers[h]) {
            res.setHeader(h, upstreamRes.headers[h]);
          }
        }
        upstreamRes.pipe(res);
      }
    );

    upstreamReq.on('error', (err) => {
      if (!res.headersSent) {
        res.status(502).json({ error: `ไม่สามารถเชื่อมต่อตัวแปลงสตรีมกล้องได้ (${err.code || err.message})` });
      } else {
        try { res.end(); } catch (_) {}
      }
    });

    req.on('close', () => {
      upstreamReq.destroy();
    });

    upstreamReq.end();
  }
}

module.exports = {
  GO2RTC_URL,
  Go2RtcBridge,
  extractYouTubeVideoId,
  maskStreamUrl,
  parseLiveStreamInput
};
