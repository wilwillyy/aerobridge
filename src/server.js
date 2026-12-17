import http from 'node:http';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_CONFIG,
  SRS_BIN_PATH,
  SRS_HTML_DIR,
  SRS_RUNTIME_CONF_PATH,
  SRS_WORKDIR,
} from './config.js';
import { listLanInterfaces, pickDefaultLanIp } from './network.js';
import { checkAllPorts } from './ports.js';
import { SrsManager } from './srs-manager.js';
import { TelemetryTracker } from './telemetry.js';
import { buildOutputs } from './outputs.js';
import { createRequestHandler } from './routes.js';

const HUD_KEY_RE = /hud|phone/i;

function createSrsManager(cfg, override) {
  if (override) return override;
  return new SrsManager({
    binPath: SRS_BIN_PATH,
    workDir: SRS_WORKDIR,
    confPath: SRS_RUNTIME_CONF_PATH,
    htmlDir: SRS_HTML_DIR,
    controlPort: cfg.controlPort,
    rtmpPort: cfg.rtmpPort,
    httpFlvPort: cfg.httpFlvPort,
    httpApiPort: cfg.httpApiPort,
    rtcUdpPort: cfg.rtcUdpPort,
  });
}

function wireSseEvents(telemetry, srsManager, sseClients, getOutputsPayload) {
  const broadcast = (eventName, payload) => {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) client.write(frame);
  };
  let logFlushTimer = null;
  const scheduleLogFlush = () => {
    if (logFlushTimer) return;
    logFlushTimer = setTimeout(() => {
      logFlushTimer = null;
      broadcast('logs', srsManager.getLogs().slice(-25));
    }, 500);
    if (logFlushTimer.unref) logFlushTimer.unref();
  };
  telemetry.on('update', (snap) => broadcast('telemetry', snap));
  telemetry.on('stream-adopted', () => broadcast('outputs', getOutputsPayload()));
  srsManager.on('state', (engine) => broadcast('engine', engine));
  srsManager.on('log', scheduleLogFlush);
  return {
    broadcast,
    clearTimers: () => {
      if (logFlushTimer) {
        clearTimeout(logFlushTimer);
        logFlushTimer = null;
      }
    },
  };
}

async function startServerAndEngine({ server, cfg, srsManager, telemetry, autoStartSrs, getLanIp, onLanWatchTick }) {
  telemetry.startPolling(1000);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(cfg.controlPort, '0.0.0.0', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  if (autoStartSrs && srsManager.binaryExists()) {
    const ports = await checkAllPorts(cfg);
    if (ports.every((p) => p.available)) {
      try {
        await srsManager.start(getLanIp());
      } catch (err) {
        srsManager.appendLog('supervisor', `Auto-start SRS dilewati: ${err.message}`);
      }
    }
  }
  const lanWatchTimer = onLanWatchTick ? setInterval(() => onLanWatchTick(), 5000) : null;
  if (lanWatchTimer?.unref) lanWatchTimer.unref();
  return lanWatchTimer;
}

async function stopServerAndEngine({ server, srsManager, telemetry, sseClients, lanWatchTimer, clearEventTimers }) {
  if (lanWatchTimer) clearInterval(lanWatchTimer);
  if (clearEventTimers) clearEventTimers();
  telemetry.stopPolling();
  for (const client of sseClients) client.end();
  sseClients.clear();
  await srsManager.stop();
  await new Promise((resolve) => server.close(() => resolve()));
}

function syncActiveLanIp(state) {
  const interfaces = listLanInterfaces();
  const stillValid = interfaces.some((iface) => iface.address === state.selectedLanIp);
  if (!stillValid || (state.selectedLanIp === '127.0.0.1' && interfaces.length > 0)) {
    const nextIp = pickDefaultLanIp(interfaces).address;
    const changed = nextIp !== state.selectedLanIp;
    state.selectedLanIp = nextIp;
    return { changed, interfaces };
  }
  return { changed: false, interfaces };
}

async function buildStatusSnapshot({ cfg, srsManager, telemetry, state, outputs, currentOutputs }) {
  const { changed, interfaces } = syncActiveLanIp(state);
  const resolvedOutputs = changed && currentOutputs ? currentOutputs() : outputs;
  const engine = srsManager.getState();
  return {
    engine,
    lanIp: state.selectedLanIp,
    isLoopbackFallback: state.selectedLanIp === '127.0.0.1',
    interfaces,
    sourceMode: state.sourceMode,
    streamKey: state.streamKey,
    droneStreamKey: state.droneStreamKey,
    phoneHudStreamKey: state.phoneHudStreamKey,
    ports: await checkAllPorts(cfg, { srsRunning: engine.state === 'running' }),
    telemetry: telemetry.getSnapshot(),
    outputs: resolvedOutputs,
    logs: srsManager.getLogs().slice(-25),
  };
}

function resolveTargetSource(state, activeStreams, mode, requestedKey) {
  if (mode === 'stream' && requestedKey) {
    const nextMode = HUD_KEY_RE.test(requestedKey) ? 'phone-hud' : 'drone';
    if (nextMode === 'phone-hud') state.phoneHudStreamKey = requestedKey;
    else state.droneStreamKey = requestedKey;
    return { nextMode, nextKey: requestedKey };
  }
  if (mode === 'phone-hud') {
    const activeHud = activeStreams.find((s) => HUD_KEY_RE.test(s.name));
    const nextKey = requestedKey || activeHud?.name || state.phoneHudStreamKey;
    state.phoneHudStreamKey = nextKey;
    return { nextMode: 'phone-hud', nextKey };
  }
  const activeDrone =
    activeStreams.find((s) => s.name === state.droneStreamKey) ||
    activeStreams.find((s) => !HUD_KEY_RE.test(s.name));
  const nextKey = requestedKey || activeDrone?.name || state.droneStreamKey;
  state.droneStreamKey = nextKey;
  return { nextMode: 'drone', nextKey };
}

function createStateContext({ cfg, srsManager, telemetry, sseClients, state }) {
  const currentOutputs = () =>
    buildOutputs({
      lanIp: state.selectedLanIp,
      rtmpPort: cfg.rtmpPort,
      httpFlvPort: cfg.httpFlvPort,
      httpApiPort: cfg.httpApiPort,
      controlPort: cfg.controlPort,
      appName: state.appName,
      streamKey: state.streamKey,
      droneStreamKey: state.droneStreamKey,
      phoneHudStreamKey: state.phoneHudStreamKey,
    });

  const outputsPayload = () => ({
    sourceMode: state.sourceMode,
    streamKey: state.streamKey,
    droneStreamKey: state.droneStreamKey,
    phoneHudStreamKey: state.phoneHudStreamKey,
    outputs: currentOutputs(),
  });

  telemetry.on('stream-adopted', ({ appName, streamKey }) => {
    state.appName = appName || state.appName;
    state.streamKey = streamKey || state.streamKey;
    if (HUD_KEY_RE.test(state.streamKey)) {
      state.sourceMode = 'phone-hud';
      state.phoneHudStreamKey = state.streamKey;
    } else {
      state.sourceMode = 'drone';
      state.droneStreamKey = state.streamKey;
    }
  });

  const { broadcast, clearTimers } = wireSseEvents(telemetry, srsManager, sseClients, outputsPayload);

  return {
    cfg,
    srsManager,
    telemetry,
    sseClients,
    clearEventTimers: clearTimers,
    getState: () => ({ ...state }),
    setLanIp: (ip) => {
      state.selectedLanIp = ip;
    },
    setStreamKey: (key) => {
      state.streamKey = key;
      state.droneStreamKey = key;
      state.sourceMode = 'drone';
    },
    selectSource: async (mode, requestedKey) => {
      const { nextMode, nextKey } = resolveTargetSource(state, telemetry.activeStreams, mode, requestedKey);
      state.sourceMode = nextMode;
      state.streamKey = nextKey;
      telemetry.setStreamKey(nextKey, { manual: true });
      await telemetry.pollOnce();
      broadcast('outputs', outputsPayload());
    },
    buildStatusPayload: () =>
      buildStatusSnapshot({
        cfg,
        srsManager,
        telemetry,
        state,
        outputs: currentOutputs(),
        currentOutputs,
      }),
    currentOutputs,
    broadcastOutputs: () => broadcast('outputs', outputsPayload()),
  };
}

/**
 * Creates the AeroBridge HTTP + SSE + SRS control server instance.
 * @param {Partial<typeof DEFAULT_CONFIG> & { srsManager?: SrsManager, telemetry?: TelemetryTracker, autoStartSrs?: boolean }} [options]
 */
export function createAppServer(options = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...options };
  const state = {
    selectedLanIp: pickDefaultLanIp(listLanInterfaces()).address,
    streamKey: cfg.defaultStreamKey,
    droneStreamKey: cfg.defaultStreamKey,
    phoneHudStreamKey: 'phone-hud',
    appName: cfg.appName,
    sourceMode: 'drone',
  };
  const sseClients = new Set();
  const srsManager = createSrsManager(cfg, options.srsManager);
  const telemetry =
    options.telemetry ||
    new TelemetryTracker({ httpApiPort: cfg.httpApiPort, appName: state.appName, streamKey: state.streamKey });

  const ctx = createStateContext({ cfg, srsManager, telemetry, sseClients, state });
  const server = http.createServer(createRequestHandler(ctx));
  let lanWatchTimer = null;

  const handleLanWatchTick = async () => {
    const { changed } = syncActiveLanIp(state);
    if (!changed) return;
    ctx.broadcastOutputs();
    if (srsManager.getState().state === 'running' && telemetry.getSnapshot().tally !== 'ON_AIR') {
      try {
        await srsManager.restart(state.selectedLanIp);
      } catch {
        // Ignore transient network switch restart errors.
      }
    }
  };

  return {
    server,
    cfg,
    srsManager,
    telemetry,
    start: async () => {
      lanWatchTimer = await startServerAndEngine({
        server,
        cfg,
        srsManager,
        telemetry,
        autoStartSrs: options.autoStartSrs !== false,
        getLanIp: () => state.selectedLanIp,
        onLanWatchTick: handleLanWatchTick,
      });
      return server;
    },
    shutdown: () =>
      stopServerAndEngine({
        server,
        srsManager,
        telemetry,
        sseClients,
        lanWatchTimer,
        clearEventTimers: ctx.clearEventTimers,
      }),
  };
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const app = createAppServer();
  app.start()
    .then(() => {
      const addr = app.server.address();
      const port = typeof addr === 'object' && addr ? addr.port : app.cfg.controlPort;
      process.stdout.write(`AeroBridge Control Room: http://127.0.0.1:${port}\n`);
      process.stdout.write(`Clean Feed HDMI Output:  http://127.0.0.1:${port}/output\n`);
    })
    .catch((err) => {
      process.stderr.write(`Failed to start AeroBridge: ${err.message}\n`);
      process.exit(1);
    });

  const handleSignal = () => {
    app.shutdown().finally(() => process.exit(0));
  };
  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
}
