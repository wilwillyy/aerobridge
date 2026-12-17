import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import QRCode from 'qrcode';
import { PUBLIC_DIR, ROOT_DIR, sanitizeStreamKey } from './config.js';
import { listLanInterfaces } from './network.js';
import { buildVlcPlaylist } from './outputs.js';
import { proxyBroadcastMpegTs } from './ts-relay.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

export function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readRawBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const raw = await readRawBody(req);
  return raw.trim() ? JSON.parse(raw) : {};
}

async function serveFile(res, filePath, contentTypeOverride = null) {
  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': contentTypeOverride || MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch (err) {
    sendJson(res, err.code === 'ENOENT' ? 404 : 500, {
      error: err.code === 'ENOENT' ? 'File not found' : err.message,
    });
  }
}

function proxyHttpFlv(req, res, httpFlvPort, appName, streamKey) {
  let cleaned = false;
  const upstream = http.request(
    { host: '127.0.0.1', port: httpFlvPort, path: `/${appName}/${streamKey}.flv`, method: 'GET', agent: false },
    (upstreamRes) => {
      res.socket?.setNoDelay?.(true);
      res.writeHead(upstreamRes.statusCode || 200, {
        'Content-Type': upstreamRes.headers['content-type'] || 'video/x-flv',
        'Cache-Control': 'no-store',
      });
      res.flushHeaders?.();
      upstreamRes.pipe(res);
    },
  );
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    upstream.destroy();
  };
  upstream.on('socket', (socket) => socket.setNoDelay(true));
  upstream.on('error', (err) => {
    if (!res.headersSent) {
      sendJson(res, 502, { error: `HTTP-FLV upstream error: ${err.message}` });
    } else {
      res.end();
    }
  });
  req.on('aborted', cleanup);
  res.on('close', cleanup);
  upstream.end();
}

function proxyWhepOffer(sdpOffer, httpApiPort, appName, streamKey) {
  return new Promise((resolve, reject) => {
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: httpApiPort,
        path: `/rtc/v1/whep/?app=${encodeURIComponent(appName)}&stream=${encodeURIComponent(streamKey)}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/sdp',
          'Content-Length': Buffer.byteLength(sdpOffer),
        },
        timeout: 4000,
      },
      (upstreamRes) => {
        const chunks = [];
        upstreamRes.on('data', (chunk) => chunks.push(chunk));
        upstreamRes.on('end', () => {
          resolve({
            statusCode: upstreamRes.statusCode || 502,
            contentType: upstreamRes.headers['content-type'] || 'application/sdp',
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    upstream.on('error', reject);
    upstream.on('timeout', () => upstream.destroy(new Error('WHEP upstream timeout')));
    upstream.write(sdpOffer);
    upstream.end();
  });
}

function handleStaticRoute(pathname, res) {
  if (pathname === '/') {
    return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
  }
  if (pathname === '/output') {
    return serveFile(res, path.join(PUBLIC_DIR, 'output.html'));
  }
  if (pathname === '/vendor/mpegts.js') {
    const vendorPath = path.join(ROOT_DIR, 'node_modules', 'mpegts.js', 'dist', 'mpegts.js');
    return serveFile(res, vendorPath, 'application/javascript; charset=utf-8');
  }
  if (pathname.startsWith('/css/') || pathname.startsWith('/js/')) {
    const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
    const resolved = path.join(PUBLIC_DIR, safeRel);
    if (!resolved.startsWith(PUBLIC_DIR)) {
      return sendJson(res, 403, { error: 'Forbidden' });
    }
    return serveFile(res, resolved);
  }
  return null;
}

async function handleApiPost(pathname, url, req, res, ctx) {
  const { cfg, srsManager, telemetry, getState, setLanIp, setStreamKey, selectSource, buildStatusPayload } = ctx;

  if (pathname === '/api/network/select') {
    const body = await readJsonBody(req);
    const match = listLanInterfaces().find((item) => item.address === body.address);
    if (!match && body.address !== '127.0.0.1') {
      return sendJson(res, 400, { error: 'Interface IP tidak ditemukan.' });
    }
    setLanIp(body.address);
    if (srsManager.getState().state === 'running') {
      await srsManager.restart(body.address);
    }
    return sendJson(res, 200, await buildStatusPayload());
  }

  if (pathname === '/api/source/select') {
    const body = await readJsonBody(req);
    const mode = body.mode === 'phone-hud' ? 'phone-hud' : body.mode === 'stream' ? 'stream' : 'drone';
    let requestedKey = null;
    if (body.streamKey) {
      requestedKey = sanitizeStreamKey(body.streamKey);
      if (!requestedKey) {
        return sendJson(res, 400, { error: 'Stream key tidak valid.' });
      }
    }
    await selectSource(mode, requestedKey);
    return sendJson(res, 200, await buildStatusPayload());
  }

  if (pathname === '/api/stream-key') {
    const body = await readJsonBody(req);
    const validKey = sanitizeStreamKey(body.streamKey);
    if (!validKey) {
      return sendJson(res, 400, {
        error: 'Stream key hanya boleh huruf, angka, tanda hubung (-), atau garis bawah (_).',
      });
    }
    setStreamKey(validKey);
    telemetry.setStreamKey(validKey);
    return sendJson(res, 200, await buildStatusPayload());
  }

  if (pathname === '/api/engine/start') {
    await srsManager.start(getState().selectedLanIp);
    return sendJson(res, 200, await buildStatusPayload());
  }
  if (pathname === '/api/engine/stop') {
    await srsManager.stop();
    telemetry.resetToStandby();
    return sendJson(res, 200, await buildStatusPayload());
  }
  if (pathname === '/api/engine/restart') {
    await srsManager.restart(getState().selectedLanIp);
    return sendJson(res, 200, await buildStatusPayload());
  }

  if (pathname === '/api/hooks/on-publish') {
    const body = await readJsonBody(req);
    const result = telemetry.handlePublish(body);
    srsManager.appendLog('hook', `on_publish app=${body.app || cfg.appName} stream=${body.stream || ''}`);
    return sendJson(res, 200, { code: 0, ...result });
  }
  if (pathname === '/api/hooks/on-unpublish') {
    const body = await readJsonBody(req);
    telemetry.handleUnpublish(body);
    srsManager.appendLog('hook', `on_unpublish app=${body.app || cfg.appName} stream=${body.stream || ''}`);
    return sendJson(res, 200, { code: 0 });
  }

  if (pathname === '/api/rtc/whep') {
    const offerSdp = await readRawBody(req);
    const key = sanitizeStreamKey(url.searchParams.get('stream') || getState().streamKey) || getState().streamKey;
    const whepRes = await proxyWhepOffer(offerSdp, cfg.httpApiPort, cfg.appName, key);
    res.writeHead(whepRes.statusCode, { 'Content-Type': whepRes.contentType, 'Cache-Control': 'no-store' });
    return res.end(whepRes.body);
  }

  return sendJson(res, 404, { error: 'Not found' });
}

async function handleApiGet(pathname, url, req, res, ctx) {
  const { cfg, srsManager, telemetry, sseClients, getState, buildStatusPayload, currentOutputs } = ctx;

  if (pathname === '/api/status') {
    return sendJson(res, 200, await buildStatusPayload());
  }
  if (pathname === '/api/network/interfaces') {
    return sendJson(res, 200, { selectedLanIp: getState().selectedLanIp, interfaces: listLanInterfaces() });
  }
  if (pathname === '/api/outputs') {
    return sendJson(res, 200, {
      lanIp: getState().selectedLanIp,
      streamKey: getState().streamKey,
      outputs: currentOutputs(),
    });
  }
  if (pathname === '/api/outputs/vlc.m3u') {
    res.writeHead(200, {
      'Content-Type': 'audio/x-mpegurl; charset=utf-8',
      'Content-Disposition': `attachment; filename="aerobridge-${getState().streamKey}.m3u"`,
      'Cache-Control': 'no-store',
    });
    return res.end(buildVlcPlaylist(currentOutputs()));
  }
  if (pathname === '/api/qrcode') {
    const customKey = sanitizeStreamKey(url.searchParams.get('key') || '');
    const targetUrl = customKey
      ? `rtmp://${getState().selectedLanIp}:${cfg.rtmpPort}/${cfg.appName}/${customKey}`
      : currentOutputs().djiFly.rtmpUrl;
    const svg = await QRCode.toString(targetUrl, {
      type: 'svg',
      margin: 2,
      width: 192,
      color: { dark: '#141415', light: '#ffffff' },
    });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(svg);
  }
  if (pathname.startsWith('/api/flv/')) {
    const rawStream = pathname.slice('/api/flv/'.length).replace(/\.flv$/, '');
    const key = sanitizeStreamKey(rawStream) || getState().streamKey;
    return proxyHttpFlv(req, res, cfg.httpFlvPort, cfg.appName, key);
  }
  if (pathname.startsWith('/api/ts/')) {
    const rawStream = pathname.slice('/api/ts/'.length).replace(/\.ts$/, '');
    const key = sanitizeStreamKey(rawStream) || getState().streamKey;
    return proxyBroadcastMpegTs(req, res, { httpFlvPort: cfg.httpFlvPort, appName: cfg.appName, streamKey: key });
  }
  if (pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`event: telemetry\ndata: ${JSON.stringify(telemetry.getSnapshot())}\n\n`);
    res.write(`event: engine\ndata: ${JSON.stringify(srsManager.getState())}\n\n`);
    sseClients.add(res);
    const dropClient = () => sseClients.delete(res);
    req.on('aborted', dropClient);
    res.on('close', dropClient);
    return;
  }

  return sendJson(res, 404, { error: 'Not found' });
}

export function createRequestHandler(ctx) {
  return async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const { pathname } = url;

    try {
      if (req.method === 'GET') {
        const staticHandled = handleStaticRoute(pathname, res);
        if (staticHandled) return staticHandled;
        return await handleApiGet(pathname, url, req, res, ctx);
      }
      if (req.method === 'POST') {
        return await handleApiPost(pathname, url, req, res, ctx);
      }
      return sendJson(res, 405, { error: 'Method not allowed' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  };
}
