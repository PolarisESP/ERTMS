const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const MAX_DMI_BODY_BYTES = 64 * 1024;
const MOBILE_STALE_MS = 12000;
const STREAM_POLL_MS = 16; // ~60 Hz shared poller for 1:1 low-latency sync
const STREAM_PING_MS = 2000;
const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const upstreamAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 5000,
  maxSockets: 4,
});

let dmiMirrorState = {
  seq: 0,
  updatedAt: 0,
  sourceId: null,
  state: null,
};

let lastMobileHttpAt = 0;
let lastBroadcastMobileConnected = false;
const sseClients = new Set(); // { res, isMobile }
let pollerTimer = null;
let pollInFlight = false;
let lastHttpInterestAt = 0;
let latestTelemetryJson = null;
let latestTelemetryAt = 0;
let lastSsePushAt = 0;
let lastOfflineBroadcastAt = 0;

function isLoopbackAddress(addr) {
  if (!addr) return true;
  return LOOPBACK_ADDRS.has(String(addr).trim());
}

function isMobileRequest(req) {
  const remoteIp = req.socket?.remoteAddress || '';
  if (!isLoopbackAddress(remoteIp)) return true;
  const headerRole = String(req.headers?.['x-ertms-client'] || '').toLowerCase();
  if (headerRole === 'mobile') return true;
  const query = String(req.url || '').split('?', 2)[1] || '';
  return /(?:^|&)client=mobile(?:&|$)/.test(query);
}

function getMobilePresence() {
  let mobileSse = 0;
  for (const client of sseClients) {
    if (client.isMobile) mobileSse += 1;
  }
  const connected = mobileSse > 0 || (Date.now() - lastMobileHttpAt) < MOBILE_STALE_MS;
  return {
    mobileConnected: connected,
    mobileCount: mobileSse > 0 ? mobileSse : (connected ? 1 : 0),
  };
}

function buildMirrorPayload() {
  const presence = getMobilePresence();
  return {
    ...dmiMirrorState,
    mobileConnected: presence.mobileConnected,
    mobileCount: presence.mobileCount,
  };
}

function writeSseEvent(client, eventName, dataText) {
  if (!client || !client.res || client.res.destroyed || client.res.writableEnded) return false;
  // Drop stale telemetry frames if this mobile socket buffer is congested on Wi-Fi
  if (eventName === 'telemetry' && client.res.writableNeedDrain) return true;
  try {
    client.res.write(`event: ${eventName}\ndata: ${dataText}\n\n`);
    return true;
  } catch (_) {
    return false;
  }
}

function removeSseClient(client) {
  if (!sseClients.delete(client)) return false;
  const nowConnected = getMobilePresence().mobileConnected;
  if (nowConnected !== lastBroadcastMobileConnected) {
    broadcastMirrorState();
  }
  return true;
}

function broadcastMirrorState() {
  const json = JSON.stringify(buildMirrorPayload());
  let removedMobile = false;
  for (const client of Array.from(sseClients)) {
    if (!writeSseEvent(client, 'mirror', json)) {
      if (sseClients.delete(client) && client.isMobile) removedMobile = true;
    }
  }
  lastBroadcastMobileConnected = getMobilePresence().mobileConnected;
  if (removedMobile && !lastBroadcastMobileConnected) {
    const updatedJson = JSON.stringify(buildMirrorPayload());
    for (const client of Array.from(sseClients)) {
      writeSseEvent(client, 'mirror', updatedJson);
    }
  }
}

function noteMobileActivity(req, isSse = false) {
  const mobile = isMobileRequest(req);
  if (mobile && !isSse) {
    lastMobileHttpAt = Date.now();
  }
  const nowConnected = getMobilePresence().mobileConnected;
  if (nowConnected !== lastBroadcastMobileConnected) {
    lastBroadcastMobileConnected = nowConnected;
    broadcastMirrorState();
  }
  return mobile;
}

function pollUpstreamOnce() {
  if (pollInFlight) return;
  pollInFlight = true;
  const markUpstreamDown = () => {
    const now = Date.now();
    if (latestTelemetryJson && (now - latestTelemetryAt) > 1200) {
      latestTelemetryJson = null;
    }
    if ((now - lastOfflineBroadcastAt) >= 1000) {
      lastOfflineBroadcastAt = now;
      const offlineJson = JSON.stringify({
        connected: false,
        bridgeError: true,
        loco: '',
        channels: {},
        virtual: {},
        floats: [],
        trains: {},
      });
      for (const client of Array.from(sseClients)) {
        if (!writeSseEvent(client, 'telemetry', offlineJson)) {
          removeSseClient(client);
        }
      }
    }
  };
  const req = http.get(
    {
      hostname: '127.0.0.1',
      port: 8085,
      path: '/data/all?compact=1',
      agent: upstreamAgent,
    },
    (reply) => {
      const chunks = [];
      reply.on('data', (chunk) => chunks.push(chunk));
      reply.on('end', () => {
        pollInFlight = false;
        if (reply.statusCode === 200) {
          const text = Buffer.concat(chunks).toString('utf-8');
          const now = Date.now();
          const changed = text !== latestTelemetryJson;
          latestTelemetryJson = text;
          latestTelemetryAt = now;
          if (changed || (now - lastSsePushAt) >= 400) {
            lastSsePushAt = now;
            for (const client of Array.from(sseClients)) {
              if (!writeSseEvent(client, 'telemetry', text)) {
                removeSseClient(client);
              }
            }
          }
        } else {
          markUpstreamDown();
        }
      });
      reply.on('error', () => {
        pollInFlight = false;
        markUpstreamDown();
      });
    },
  );
  req.on('error', () => {
    pollInFlight = false;
    markUpstreamDown();
  });
  req.setTimeout(900, () => req.destroy(new Error('RailDriver timeout')));
}

function ensurePollerRunning() {
  if (pollerTimer) return;
  pollUpstreamOnce();
  pollerTimer = setInterval(() => {
    const now = Date.now();
    // Periodically re-check mobile HTTP timeout expiry so PC unmutes when mobile disconnects
    const { mobileConnected } = getMobilePresence();
    if (mobileConnected !== lastBroadcastMobileConnected) {
      broadcastMirrorState();
    }
    const activeClients = sseClients.size > 0 || (now - lastHttpInterestAt) < 5000;
    if (!activeClients) {
      clearInterval(pollerTimer);
      pollerTimer = null;
      return;
    }
    pollUpstreamOnce();
  }, STREAM_POLL_MS);
  if (typeof pollerTimer.unref === 'function') pollerTimer.unref();
}

function handleStreamEndpoint(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' });
    res.end();
    return true;
  }

  req.socket?.setNoDelay?.(true);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const isMobile = isMobileRequest(req);
  const client = { res, isMobile };
  sseClients.add(client);

  // Send immediate mirror state (and latest telemetry if warm)
  writeSseEvent(client, 'mirror', JSON.stringify(buildMirrorPayload()));
  if (latestTelemetryJson && (Date.now() - latestTelemetryAt) < 1500) {
    writeSseEvent(client, 'telemetry', latestTelemetryJson);
  }

  const nowMobile = getMobilePresence().mobileConnected;
  if (nowMobile !== lastBroadcastMobileConnected) {
    broadcastMirrorState();
  }

  const cleanup = () => {
    clearInterval(pingTimer);
    removeSseClient(client);
  };

  const pingTimer = setInterval(() => {
    if (res.destroyed || res.writableEnded) {
      cleanup();
      return;
    }
    try {
      res.write(': ping\n\n');
    } catch (_) {
      cleanup();
    }
  }, STREAM_PING_MS);
  if (typeof pingTimer.unref === 'function') pingTimer.unref();

  req.once('close', cleanup);
  req.socket?.once?.('close', cleanup);
  res.once('close', cleanup);
  res.once('error', cleanup);

  ensurePollerRunning();
  return true;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function handleDmiStateEndpoint(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  noteMobileActivity(req, false);
  if (req.method === 'GET') {
    sendJson(res, 200, buildMirrorPayload());
    return true;
  }
  if (req.method === 'POST') {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_DMI_BODY_BYTES) {
        aborted = true;
        sendJson(res, 413, { error: 'Payload too large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf-8') || '{}';
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || !parsed.state || typeof parsed.state !== 'object') {
          sendJson(res, 400, { error: 'Missing state object' });
          return;
        }
        dmiMirrorState = {
          seq: dmiMirrorState.seq + 1,
          updatedAt: Date.now(),
          sourceId: typeof parsed.sourceId === 'string' ? parsed.sourceId : null,
          state: parsed.state,
        };
        const responsePayload = buildMirrorPayload();
        sendJson(res, 200, responsePayload);
        broadcastMirrorState();
      } catch (_) {
        sendJson(res, 400, { error: 'Invalid JSON' });
      }
    });
    req.on('error', () => {
      if (!res.writableEnded) res.destroy();
    });
    return true;
  }
  res.writeHead(405, { Allow: 'GET, POST' });
  res.end();
  return true;
}

// Both DMI clients share the local web server origin for telemetry, DMI mirror state, and dev changelog.
function serveTelemetry(req, res, options = {}) {
  const reqPath = (req.url || '/').split('?', 1)[0];
  if (reqPath === '/api/stream') {
    return handleStreamEndpoint(req, res);
  }
  if (reqPath === '/api/dmi-state') {
    return handleDmiStateEndpoint(req, res);
  }

  if (reqPath === '/changelog.json') {
    const candidates = [
      options.changelogPath,
      path.join(__dirname, '..', 'dist', 'changelog.json'),
      path.join(__dirname, '..', 'changelog.json'),
    ].filter(Boolean);
    const hit = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (hit) {
      try {
        const content = fs.readFileSync(hit);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(content);
        return true;
      } catch (_) {}
    }
    return false;
  }

  if (reqPath === '/control/emergency' || reqPath === '/control/sbi' || reqPath === '/control/asfa' || reqPath === '/control/radio' || reqPath === '/control/route') {
    noteMobileActivity(req, false);
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' });
      res.end();
      return true;
    }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const upstreamPost = http.request(
        {
          hostname: '127.0.0.1',
          port: 8085,
          path: reqPath,
          method: 'POST',
          agent: upstreamAgent,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': body.length,
          },
        },
        (reply) => {
          res.writeHead(reply.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
          reply.on('error', () => res.destroy());
          reply.pipe(res);
        },
      );
      upstreamPost.on('error', () => {
        if (res.destroyed || res.headersSent) return;
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Puente RailDriver no disponible' }));
      });
      upstreamPost.setTimeout(1500, () => upstreamPost.destroy(new Error('Control timeout')));
      upstreamPost.end(body);
    });
    return true;
  }

  if (reqPath !== '/data' && reqPath !== '/data/all') return false;

  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' });
    res.end();
    return true;
  }

  noteMobileActivity(req, false);
  lastHttpInterestAt = Date.now();
  ensurePollerRunning();

  if (reqPath === '/data/all' && latestTelemetryJson && (Date.now() - latestTelemetryAt) < 120) {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(latestTelemetryJson),
    });
    res.end(latestTelemetryJson);
    return true;
  }

  const upstream = http.get(
    { hostname: '127.0.0.1', port: 8085, path: reqPath === '/data/all' ? '/data/all?compact=1' : reqPath, agent: upstreamAgent },
    (reply) => {
      res.writeHead(reply.statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
      reply.on('error', () => res.destroy());
      reply.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (res.destroyed) return;
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Puente RailDriver no disponible' }));
  });
  upstream.setTimeout(1500, () => upstream.destroy(new Error('RailDriver timeout')));
  res.once('close', () => upstream.destroy());
  return true;
}

module.exports = { serveTelemetry };
