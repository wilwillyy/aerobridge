import { createIconElement, setButtonContent } from './icons.js';
import { VideoBridgePlayer } from './player.js';
import {
  applyOutputsView,
  classifyDelayLevel,
  formatDelaySeconds,
  formatTallyText,
  formatUptime,
  renderActiveStreamsView,
  renderEngineView,
  renderLogsView,
  renderPortsView,
} from './dom-views.js';

const el = {
  brandMark: document.getElementById('brand-mark'),
  tallyPill: document.getElementById('tally-pill'),
  tallyLabel: document.getElementById('tally-label'),
  engineBadge: document.getElementById('engine-badge'),
  engineLabel: document.getElementById('engine-label'),
  lanSelect: document.getElementById('lan-select'),
  engineToggleBtn: document.getElementById('engine-toggle-btn'),
  engineRestartBtn: document.getElementById('engine-restart-btn'),
  openOutputBtn: document.getElementById('open-output-btn'),
  video: document.getElementById('monitor-video'),
  placeholder: document.getElementById('monitor-placeholder'),
  placeholderTitle: document.getElementById('placeholder-title'),
  placeholderSub: document.getElementById('placeholder-sub'),
  protoSelect: document.getElementById('proto-select'),
  muteBtn: document.getElementById('mute-btn'),
  reconnectBtn: document.getElementById('reconnect-btn'),
  playerMeta: document.getElementById('player-meta'),
  sourceButtons: Array.from(document.querySelectorAll('[data-source-mode]')),
  activeStreamsBar: document.getElementById('active-streams-bar'),
  activeStreamsList: document.getElementById('active-streams-list'),
  statBitrate: document.getElementById('stat-bitrate'),
  statFps: document.getElementById('stat-fps'),
  statRes: document.getElementById('stat-res'),
  statUptime: document.getElementById('stat-uptime'),
  statDelay: document.getElementById('stat-delay'),
  statDelayWrap: document.getElementById('stat-delay-wrap'),
  ingestDroneCard: document.getElementById('ingest-drone-card'),
  ingestPhoneCard: document.getElementById('ingest-phone-card'),
  qrPlate: document.getElementById('qr-plate'),
  phoneQrPlate: document.getElementById('phone-qr-plate'),
  djiRtmpUrl: document.getElementById('dji-rtmp-url'),
  phoneRtmpUrl: document.getElementById('phone-rtmp-url'),
  phoneServerUrl: document.getElementById('phone-server-url'),
  phoneStreamKey: document.getElementById('phone-stream-key'),
  captureMirrorBtn: document.getElementById('capture-mirror-btn'),
  streamKeyForm: document.getElementById('stream-key-form'),
  streamKeyInput: document.getElementById('stream-key-input'),
  tabButtons: Array.from(document.querySelectorAll('[data-output-tab]')),
  tabPanels: Array.from(document.querySelectorAll('[data-output-panel]')),
  vlcTsUrl: document.getElementById('vlc-ts-url'),
  vlcFlvUrl: document.getElementById('vlc-flv-url'),
  vlcRtmpUrl: document.getElementById('vlc-rtmp-url'),
  obsTsUrl: document.getElementById('obs-ts-url'),
  obsFlvUrl: document.getElementById('obs-flv-url'),
  obsRtmpUrl: document.getElementById('obs-rtmp-url'),
  vmixTsUrl: document.getElementById('vmix-ts-url'),
  vmixFlvUrl: document.getElementById('vmix-flv-url'),
  vmixRtmpUrl: document.getElementById('vmix-rtmp-url'),
  portsList: document.getElementById('ports-list'),
  loopbackAlert: document.getElementById('loopback-alert'),
  engineErrorAlert: document.getElementById('engine-error-alert'),
  logsDrawer: document.getElementById('logs-drawer'),
};

let currentState = null;
let lastTally = 'STANDBY';
let lastStreamName = '';
let isMuted = true;
let decodedFps = 0;

const player = new VideoBridgePlayer({
  videoEl: el.video,
  onVideoFps: (fps) => {
    decodedFps = fps;
    if (currentState?.telemetry?.tally === 'ON_AIR' || player.isMirrorActive()) {
      el.statFps.textContent = fps > 0 ? String(fps) : '—';
    }
  },
  onDelay: (delaySec) => {
    if (currentState?.telemetry?.tally === 'ON_AIR' || player.isMirrorActive()) {
      el.statDelay.textContent = formatDelaySeconds(delaySec);
      el.statDelayWrap.dataset.delayLevel = classifyDelayLevel(delaySec);
    }
  },
  onStateChange: ({ mode, protocol, error }) => {
    if (error) {
      el.playerMeta.textContent = `${protocol} — ${error}`;
    } else if (mode === 'playing') {
      el.playerMeta.textContent = `Aktif via ${protocol}`;
    } else if (mode === 'connecting') {
      el.playerMeta.textContent = `Menghubungkan ${protocol}...`;
    } else {
      el.playerMeta.textContent = 'Menunggu sinyal RTMP';
    }
    if (!player.isMirrorActive()) {
      setButtonContent(el.captureMirrorBtn, 'smartphone', 'Tangkap Mirror HP (Lokal)');
    }
  },
});

player.setMuted(true);

async function copyText(value, button) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    setButtonContent(button, 'check', 'Tersalin');
  } catch {
    setButtonContent(button, 'copy', 'Gagal');
  }
  setTimeout(() => setButtonContent(button, 'copy', 'Salin'), 1500);
}

async function apiPost(url, payload = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function refreshQrCodes() {
  const ts = Date.now();
  const makeImg = (src, alt) => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt;
    img.width = 96;
    img.height = 96;
    return img;
  };
  el.qrPlate.replaceChildren(makeImg(`/api/qrcode?t=${ts}`, 'QR Code RTMP DJI Fly'));
  const phoneKey = currentState?.phoneHudStreamKey || 'phone-hud';
  el.phoneQrPlate.replaceChildren(makeImg(`/api/qrcode?key=${encodeURIComponent(phoneKey)}&t=${ts}`, 'QR Code RTMP Full Layar HP'));
}

async function selectStreamByName(streamKey) {
  renderState(await apiPost('/api/source/select', { mode: 'stream', streamKey }), { forceReconnect: true });
}

function renderTelemetry(snap, { forceReconnect = false } = {}) {
  el.tallyPill.dataset.tally = player.isMirrorActive() ? 'ON_AIR' : snap.tally;
  el.tallyLabel.textContent = player.isMirrorActive() ? 'Mirror HP' : formatTallyText(snap.tally);

  renderActiveStreamsView(el, snap.activeStreams, snap.streamName, selectStreamByName);

  if (player.isMirrorActive()) {
    el.placeholder.hidden = true;
    return;
  }

  el.statBitrate.textContent = snap.tally === 'ON_AIR' ? String(snap.bitrateKbps) : '0';
  el.statFps.textContent = snap.tally === 'ON_AIR' ? (decodedFps > 0 ? String(decodedFps) : '—') : '0';
  el.statRes.textContent = snap.tally === 'ON_AIR' ? snap.resolution : '—';
  el.statUptime.textContent = snap.tally === 'ON_AIR' ? formatUptime(snap.uptimeSec) : '00:00:00';
  if (snap.tally !== 'ON_AIR') {
    el.statDelay.textContent = '—';
    el.statDelayWrap.dataset.delayLevel = 'idle';
  }

  if (snap.tally === 'ON_AIR') {
    el.placeholder.hidden = true;
    if (snap.videoCodec && snap.videoCodec !== '—') {
      el.playerMeta.textContent = `${snap.videoCodec}/${snap.audioCodec} · ${snap.viewers} viewer`;
    }
    if (forceReconnect || lastTally !== 'ON_AIR' || snap.streamName !== lastStreamName) {
      player.connect(snap.streamName);
    }
  } else {
    el.placeholder.hidden = false;
    const isPhone = currentState?.sourceMode === 'phone-hud';
    const targetUrl = isPhone ? currentState?.outputs?.phoneHud?.rtmpUrl : currentState?.outputs?.djiFly?.rtmpUrl;
    el.placeholderTitle.textContent =
      snap.tally === 'SIGNAL_LOST'
        ? 'Sinyal drone terputus'
        : isPhone
          ? 'Siap menerima Full Layar HP (HUD)'
          : 'Siap menerima stream DJI Mini 2';
    el.placeholderSub.textContent = `Arahkan RTMP ke ${targetUrl || 'rtmp://LAN-IP:1935/live/drone'}`;
    if (lastTally === 'ON_AIR') player.destroy();
  }

  lastTally = snap.tally;
  lastStreamName = snap.streamName || '';
}

function renderState(state, opts = {}) {
  currentState = state;
  renderEngineView(el, state.engine);

  const optsList = state.interfaces.length
    ? state.interfaces.map((iface) => {
        const opt = document.createElement('option');
        opt.value = iface.address;
        opt.textContent = `${iface.address} (${iface.name} · ${iface.kind})`;
        opt.selected = iface.address === state.lanIp;
        return opt;
      })
    : [Object.assign(document.createElement('option'), { value: '127.0.0.1', textContent: '127.0.0.1 (Loopback)' })];

  el.lanSelect.replaceChildren(...optsList);
  el.loopbackAlert.hidden = !state.isLoopbackFallback;
  applyOutputsView(el, state.outputs, state.droneStreamKey || state.streamKey, state.sourceMode);
  renderPortsView(el, state.ports);
  renderTelemetry(state.telemetry, opts);
  renderLogsView(el, state.logs);
}

function wireStaticIcons() {
  el.brandMark.replaceChildren(createIconElement('radio', 16));
  setButtonContent(el.openOutputBtn, 'tv', 'Buka Clean Feed HDMI');
  setButtonContent(el.engineRestartBtn, 'refresh', 'Restart');
  setButtonContent(el.reconnectBtn, 'refresh', 'Reconnect');
  setButtonContent(el.muteBtn, 'volumeX', 'Audio bisu');
  setButtonContent(el.captureMirrorBtn, 'smartphone', 'Tangkap Mirror HP (Lokal)');

  for (const btn of document.querySelectorAll('[data-copy-target]')) {
    setButtonContent(btn, 'copy', 'Salin');
    btn.addEventListener('click', () => {
      const targetEl = document.getElementById(btn.dataset.copyTarget);
      if (targetEl) copyText(targetEl.textContent, btn);
    });
  }
  const m3uLink = document.getElementById('download-m3u-btn');
  if (m3uLink) setButtonContent(m3uLink, 'download', 'Unduh playlist .m3u');
}

function wireSourceAndEngineEvents() {
  el.lanSelect.addEventListener('change', async () => {
    renderState(await apiPost('/api/network/select', { address: el.lanSelect.value }));
    refreshQrCodes();
  });

  for (const btn of el.sourceButtons) {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.sourceMode;
      if (player.isMirrorActive()) player.destroy();
      lastStreamName = '';
      renderState(await apiPost('/api/source/select', { mode }), { forceReconnect: true });
      refreshQrCodes();
    });
  }

  el.captureMirrorBtn.addEventListener('click', async () => {
    if (player.isMirrorActive()) {
      player.destroy();
      if (currentState) renderTelemetry(currentState.telemetry, { forceReconnect: true });
      return;
    }
    try {
      if (await player.connectScreenMirror()) {
        el.placeholder.hidden = true;
        setButtonContent(el.captureMirrorBtn, 'eyeOff', 'Stop Mirror HP');
        renderTelemetry(currentState?.telemetry || { tally: 'STANDBY' });
      }
    } catch (err) {
      el.playerMeta.textContent = `Mirror HP dibatalkan: ${err.message}`;
    }
  });

  el.streamKeyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      renderState(await apiPost('/api/stream-key', { streamKey: el.streamKeyInput.value }), { forceReconnect: true });
      refreshQrCodes();
    } catch (err) {
      el.engineErrorAlert.hidden = false;
      el.engineErrorAlert.textContent = err.message;
    }
  });

  el.engineToggleBtn.addEventListener('click', async () => {
    const running = currentState?.engine?.state === 'running';
    try {
      renderState(await apiPost(running ? '/api/engine/stop' : '/api/engine/start'));
    } catch (err) {
      el.engineErrorAlert.hidden = false;
      el.engineErrorAlert.textContent = err.message;
    }
  });

  el.engineRestartBtn.addEventListener('click', async () => {
    try {
      renderState(await apiPost('/api/engine/restart'), { forceReconnect: true });
    } catch (err) {
      el.engineErrorAlert.hidden = false;
      el.engineErrorAlert.textContent = err.message;
    }
  });
}

function wirePlayerAndTabs() {
  el.protoSelect.addEventListener('change', () => {
    player.setPreferredProtocol(el.protoSelect.value);
    if (currentState?.telemetry?.tally === 'ON_AIR') player.connect(currentState.streamKey);
  });
  el.muteBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    player.setMuted(isMuted);
    setButtonContent(el.muteBtn, isMuted ? 'volumeX' : 'volume2', isMuted ? 'Audio bisu' : 'Audio aktif');
  });
  el.reconnectBtn.addEventListener('click', async () => {
    if (player.isMirrorActive()) return;
    const state = await (await fetch('/api/status')).json();
    lastTally = 'STANDBY';
    lastStreamName = '';
    renderState(state, { forceReconnect: true });
  });

  for (const tabBtn of el.tabButtons) {
    tabBtn.addEventListener('click', () => {
      const selected = tabBtn.dataset.outputTab;
      for (const b of el.tabButtons) b.setAttribute('aria-selected', String(b.dataset.outputTab === selected));
      for (const panel of el.tabPanels) panel.hidden = panel.dataset.outputPanel !== selected;
    });
  }
}

async function init() {
  wireStaticIcons();
  wireSourceAndEngineEvents();
  wirePlayerAndTabs();

  const state = await (await fetch('/api/status')).json();
  renderState(state);
  refreshQrCodes();

  const events = new EventSource('/api/events');
  events.addEventListener('telemetry', (ev) => {
    const snap = JSON.parse(ev.data);
    if (currentState) currentState.telemetry = snap;
    renderTelemetry(snap);
  });
  events.addEventListener('outputs', (ev) => {
    const payload = JSON.parse(ev.data);
    if (currentState) {
      currentState.streamKey = payload.streamKey;
      currentState.droneStreamKey = payload.droneStreamKey || currentState.droneStreamKey;
      currentState.phoneHudStreamKey = payload.phoneHudStreamKey || currentState.phoneHudStreamKey;
      currentState.sourceMode = payload.sourceMode || currentState.sourceMode;
      currentState.outputs = payload.outputs;
    }
    applyOutputsView(el, payload.outputs, payload.droneStreamKey || payload.streamKey, payload.sourceMode);
    refreshQrCodes();
  });
  events.addEventListener('engine', (ev) => renderEngineView(el, JSON.parse(ev.data)));
  events.addEventListener('logs', (ev) => renderLogsView(el, JSON.parse(ev.data)));
}

init();
