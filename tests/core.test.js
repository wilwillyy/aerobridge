import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { resolveSrsBinPath, sanitizeStreamKey } from '../src/config.js';
import { listLanInterfaces, pickDefaultLanIp } from '../src/network.js';
import { renderSrsConfig } from '../src/srs-config.js';
import { buildOutputs, buildVlcPlaylist } from '../src/outputs.js';
import { TelemetryTracker } from '../src/telemetry.js';
import { isNoisyPollLogLine } from '../src/srs-manager.js';
import { buildFfmpegTsArgs } from '../src/ts-relay.js';
import { createAppServer } from '../src/server.js';
import { classifyDelayLevel, formatDelaySeconds } from '../public/js/dom-views.js';
import { isStatusRunning, parsePidText } from '../scripts/win-launcher.mjs';

function requestJson(port, path, method = 'GET', bodyObj = null) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ statusCode: res.statusCode, headers: res.headers, text });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('sanitizeStreamKey validates safe keys and rejects unsafe ones', () => {
  assert.equal(sanitizeStreamKey('drone'), 'drone');
  assert.equal(sanitizeStreamKey('mini2_cam-01 '), 'mini2_cam-01');
  assert.equal(sanitizeStreamKey('../bad'), null);
  assert.equal(sanitizeStreamKey(''), null);
  assert.equal(sanitizeStreamKey('has space'), null);
});

test('listLanInterfaces prioritizes physical en0 RFC1918 IPv4 over VPN/link-local', () => {
  const sample = {
    lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', internal: true }],
    utun3: [{ address: '100.64.0.1', netmask: '255.192.0.0', family: 'IPv4', internal: false }],
    en5: [{ address: '169.254.10.2', netmask: '255.255.0.0', family: 'IPv4', internal: false }],
    en0: [{ address: '192.168.1.50', netmask: '255.255.255.0', family: 'IPv4', internal: false }],
  };
  const ifaces = listLanInterfaces(sample);
  assert.equal(ifaces.length, 2);
  assert.equal(ifaces[0].name, 'en0');
  assert.equal(ifaces[0].address, '192.168.1.50');
  const picked = pickDefaultLanIp(ifaces);
  assert.equal(picked.address, '192.168.1.50');
  assert.equal(picked.isLoopbackFallback, false);
});

test('listLanInterfaces prioritizes Windows Wi-Fi and Ethernet ahead of virtual/VPN adapters', () => {
  const winSample = {
    'vEthernet (WSL)': [{ address: '172.25.160.1', netmask: '255.255.240.0', family: 'IPv4', internal: false }],
    Tailscale: [{ address: '100.88.12.4', netmask: '255.192.0.0', family: 'IPv4', internal: false }],
    'VMware Network Adapter VMnet8': [
      { address: '192.168.181.1', netmask: '255.255.255.0', family: 'IPv4', internal: false },
    ],
    'Wi-Fi': [{ address: '192.168.0.105', netmask: '255.255.255.0', family: 'IPv4', internal: false }],
  };
  const ifaces = listLanInterfaces(winSample);
  assert.equal(ifaces[0].name, 'Wi-Fi');
  assert.equal(ifaces[0].address, '192.168.0.105');
  assert.equal(ifaces[0].kind, 'Wi-Fi / Primary');
});

test('resolveSrsBinPath selects Windows srs.exe and win-launcher helpers parse state cleanly', () => {
  const winBin = resolveSrsBinPath('C:\\AeroBridge\\app\\.srs-runtime\\srs\\trunk', 'win32');
  assert.ok(winBin.endsWith('srs.exe'));
  assert.equal(parsePidText(' 12345 \r\n'), 12345);
  assert.equal(parsePidText('not-a-pid'), null);
  assert.equal(isStatusRunning({ engine: { state: 'running' } }), true);
  assert.equal(isStatusRunning({ engine: { state: 'starting' } }), false);
});

test('renderSrsConfig emits low-latency directives and dynamic candidate/hooks', () => {
  const conf = renderSrsConfig({
    lanIp: '192.168.10.25',
    controlPort: 3840,
    rtmpPort: 1935,
    httpFlvPort: 8080,
    httpApiPort: 1985,
    rtcUdpPort: 8000,
    htmlDir: '/tmp/srs-html',
  });
  assert.match(conf, /tcp_nodelay\s+on;/);
  assert.match(conf, /min_latency\s+on;/);
  const playMatch = conf.match(/play\s*\{([\s\S]*?)\}/);
  assert.ok(playMatch, 'play block should exist in generated SRS config');
  const playBlock = playMatch[1];
  assert.match(playBlock, /time_jitter\s+off;/);
  assert.match(playBlock, /gop_cache\s+off;/);
  assert.match(playBlock, /reduce_sequence_header\s+on;/);
  assert.match(playBlock, /queue_length\s+6;/);
  assert.match(playBlock, /mw_latency\s+30;/);
  assert.match(playBlock, /send_min_interval\s+0;/);
  assert.match(playBlock, /mix_correct\s+on;/);
  assert.match(conf, /keep_bframe\s+off;/);
  assert.match(conf, /mr\s+off;/);
  assert.match(conf, /candidate\s+192\.168\.10\.25;/);
  assert.match(conf, /on_publish\s+http:\/\/127\.0\.0\.1:3840\/api\/hooks\/on-publish;/);
  assert.match(conf, /rtmp_to_rtc\s+on;/);
});

test('isNoisyPollLogLine filters internal localhost HTTP API chatter without hiding stream logs', () => {
  assert.equal(isNoisyPollLogLine('HTTP #0 127.0.0.1:62768 GET http://127.0.0.1:1985/api/v1/streams/, content-length=-1'), true);
  assert.equal(isNoisyPollLogLine('TCP: before dispose resource(HttpConn)(0x600000af8100), conns=1'), true);
  assert.equal(isNoisyPollLogLine('client disconnect peer. ret=1007'), true);
  assert.equal(isNoisyPollLogLine('RTMP client publish stream=/live/drone, tcUrl=rtmp://192.168.1.126:1935/live'), false);
  assert.equal(isNoisyPollLogLine('SRS running (pid=25610, candidate=192.168.1.126)'), false);
});

test('buildOutputs and buildVlcPlaylist include MPEG-TS Anti-Freeze, HTTP-FLV, RTMP, and VLC caching option', () => {
  const outputs = buildOutputs({
    lanIp: '192.168.1.88',
    rtmpPort: 1935,
    httpFlvPort: 8080,
    httpApiPort: 1985,
    controlPort: 3840,
    appName: 'live',
    streamKey: 'mini2',
  });
  assert.equal(outputs.djiFly.rtmpUrl, 'rtmp://192.168.1.88:1935/live/mini2');
  assert.equal(outputs.phoneHud.rtmpUrl, 'rtmp://192.168.1.88:1935/live/phone-hud');
  assert.equal(outputs.vlc.mpegTsUrl, 'http://192.168.1.88:3840/api/ts/mini2.ts');
  assert.equal(outputs.vlc.httpFlvUrl, 'http://192.168.1.88:8080/live/mini2.flv');
  assert.equal(outputs.obs.rtmpUrl, 'rtmp://192.168.1.88:1935/live/mini2');
  assert.equal(outputs.vmix.httpFlvUrl, 'http://192.168.1.88:8080/live/mini2.flv');

  const m3u = buildVlcPlaylist(outputs);
  assert.ok(m3u.startsWith('#EXTM3U'));
  assert.ok(m3u.includes('#EXTVLCOPT:network-caching=250'));
  assert.ok(m3u.includes('http://192.168.1.88:3840/api/ts/mini2.ts'));
  assert.ok(m3u.includes('http://192.168.1.88:8080/live/mini2.flv'));

  const ffArgs = buildFfmpegTsArgs('http://127.0.0.1:8080/live/mini2.flv');
  assert.ok(ffArgs.includes('+nobuffer+genpts+discardcorrupt'));
  assert.ok(ffArgs.includes('low_delay'));
  assert.equal(ffArgs[ffArgs.indexOf('-probesize') + 1], '262144');
  assert.equal(ffArgs[ffArgs.indexOf('-analyzeduration') + 1], '1000000');
  assert.equal(ffArgs[ffArgs.indexOf('-flush_packets') + 1], '1');
});

test('formatDelaySeconds and classifyDelayLevel format latency in seconds', () => {
  assert.equal(formatDelaySeconds(null), '—');
  assert.equal(formatDelaySeconds(undefined), '—');
  assert.equal(formatDelaySeconds(0.38), '0.38');
  assert.equal(formatDelaySeconds(1.254), '1.25');
  assert.equal(formatDelaySeconds(12.34), '12.3');
  assert.equal(classifyDelayLevel(null), 'idle');
  assert.equal(classifyDelayLevel(0.4), 'good');
  assert.equal(classifyDelayLevel(1.8), 'warn');
  assert.equal(classifyDelayLevel(3.2), 'high');
});

test('Control Server API serves status, SVG QR, M3U playlist, and updates tally via hooks', async () => {
  class FakeSrsManager extends EventEmitter {
    binaryExists() {
      return false;
    }
    appendLog() {}
    getState() {
      return { state: 'stopped', pid: null, startedAt: null, lastError: null, binaryExists: false };
    }
    getLogs() {
      return [];
    }
    async stop() {
      return this.getState();
    }
  }

  const fakeSrs = new FakeSrsManager();
  const telemetry = new TelemetryTracker({ httpApiPort: 1985, appName: 'live', streamKey: 'drone' });
  const app = createAppServer({
    controlPort: 0,
    autoStartSrs: false,
    srsManager: fakeSrs,
    telemetry,
  });

  await app.start();
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    const indexHtml = await requestJson(port, '/');
    assert.equal(indexHtml.statusCode, 200);
    assert.ok(indexHtml.text.includes('stat-delay'));

    const statusRes = await requestJson(port, '/api/status');
    assert.equal(statusRes.statusCode, 200);
    const status = JSON.parse(statusRes.text);
    assert.equal(status.streamKey, 'drone');
    assert.equal(status.telemetry.tally, 'STANDBY');

    const qrRes = await requestJson(port, '/api/qrcode');
    assert.equal(qrRes.statusCode, 200);
    assert.ok(qrRes.text.includes('<svg'));

    const m3uRes = await requestJson(port, '/api/outputs/vlc.m3u');
    assert.equal(m3uRes.statusCode, 200);
    assert.ok(m3uRes.text.includes('#EXTM3U'));

    const pubRes = await requestJson(port, '/api/hooks/on-publish', 'POST', {
      app: 'live',
      stream: 'drone',
    });
    assert.equal(pubRes.statusCode, 200);
    assert.equal(JSON.parse(pubRes.text).code, 0);

    const afterPub = JSON.parse((await requestJson(port, '/api/status')).text);
    assert.equal(afterPub.telemetry.tally, 'ON_AIR');

    const unpubRes = await requestJson(port, '/api/hooks/on-unpublish', 'POST', {
      app: 'live',
      stream: 'drone',
    });
    assert.equal(unpubRes.statusCode, 200);
    const afterUnpub = JSON.parse((await requestJson(port, '/api/status')).text);
    assert.equal(afterUnpub.telemetry.tally, 'SIGNAL_LOST');

    const outputHtml = await requestJson(port, '/output');
    assert.equal(outputHtml.statusCode, 200);
    assert.ok(outputHtml.text.includes('floating-hud'));

    const adoptRes = await requestJson(port, '/api/hooks/on-publish', 'POST', {
      app: 'live',
      stream: 'dronedrone',
    });
    assert.equal(adoptRes.statusCode, 200);
    const afterAdopt = JSON.parse((await requestJson(port, '/api/status')).text);
    assert.equal(afterAdopt.streamKey, 'dronedrone');
    assert.equal(afterAdopt.telemetry.tally, 'ON_AIR');
    assert.ok(afterAdopt.outputs.vlc.httpFlvUrl.endsWith('/live/dronedrone.flv'));

    const sourceRes = await requestJson(port, '/api/source/select', 'POST', {
      mode: 'phone-hud',
    });
    assert.equal(sourceRes.statusCode, 200);
    const afterSource = JSON.parse(sourceRes.text);
    assert.equal(afterSource.sourceMode, 'phone-hud');
    assert.equal(afterSource.streamKey, 'phone-hud');
    assert.equal(afterSource.droneStreamKey, 'dronedrone');

    const backRes = await requestJson(port, '/api/source/select', 'POST', {
      mode: 'drone',
    });
    assert.equal(backRes.statusCode, 200);
    const afterBack = JSON.parse(backRes.text);
    assert.equal(afterBack.sourceMode, 'drone');
    assert.equal(afterBack.streamKey, 'dronedrone');

    const phoneQr = await requestJson(port, '/api/qrcode?key=phone-hud');
    assert.equal(phoneQr.statusCode, 200);
    assert.ok(phoneQr.text.includes('<svg'));
  } finally {
    await app.shutdown();
  }
});
