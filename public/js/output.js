import { formatDelaySeconds } from './dom-views.js';
import { setButtonContent } from './icons.js';
import { VideoBridgePlayer } from './player.js';

const stage = document.getElementById('output-stage');
const videoEl = document.getElementById('clean-video');
const standbySlate = document.getElementById('standby-slate');
const standbyTitle = document.getElementById('standby-title');
const standbyMeta = document.getElementById('standby-meta');
const safeGuides = document.getElementById('safe-area-guides');
const cornerTrigger = document.getElementById('hud-corner-trigger');
const hud = document.getElementById('floating-hud');

const hudStatus = document.getElementById('hud-status');
const hudStatusText = document.getElementById('hud-status-text');
const btnHideHud = document.getElementById('btn-hide-hud');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnMute = document.getElementById('btn-mute');
const btnScale = document.getElementById('btn-scale');
const btnStandby = document.getElementById('btn-standby');
const btnSafe = document.getElementById('btn-safe');
const btnSource = document.getElementById('btn-source');
const btnMirror = document.getElementById('btn-mirror');
const btnReconnect = document.getElementById('btn-reconnect');
const btnBack = document.getElementById('btn-back');

let hudVisible = false;
let isMuted = true;
let scaleMode = 'contain';
let standbyMode = 'black';
let showSafeGuides = false;
let sourceMode = 'drone';
let currentStreamKey = 'drone';
let lastTally = 'STANDBY';
let activeProtoLabel = 'HTTP-FLV';
let currentDelaySec = null;
let idleTimer = null;

const player = new VideoBridgePlayer({
  videoEl,
  onDelay: (sec) => {
    currentDelaySec = sec;
    updateHudText();
  },
  onStateChange: ({ protocol }) => {
    activeProtoLabel = protocol === 'idle' ? 'HTTP-FLV' : protocol;
    if (!player.isMirrorActive()) {
      setButtonContent(btnMirror, 'smartphone', 'Mirror HP', 'C');
    }
    updateHudText();
  },
});

player.setMuted(true);

function updateHudText() {
  const delayTag = currentDelaySec !== null ? ` · ${formatDelaySeconds(currentDelaySec)} dtk` : '';
  if (player.isMirrorActive()) {
    hudStatus.dataset.tally = 'ON_AIR';
    hudStatusText.textContent = `On air · Mirror HP${delayTag}`;
    return;
  }
  const label =
    lastTally === 'ON_AIR'
      ? `On air · ${activeProtoLabel}${delayTag}`
      : lastTally === 'SIGNAL_LOST'
        ? 'Signal lost'
        : 'Standby';
  hudStatus.dataset.tally = lastTally;
  hudStatusText.textContent = label;
}

function renderStandbyOverlay() {
  if (player.isMirrorActive() || lastTally === 'ON_AIR') {
    standbySlate.hidden = true;
    return;
  }
  standbySlate.hidden = standbyMode === 'black';
  if (standbyMode === 'slate') {
    standbyTitle.textContent = lastTally === 'SIGNAL_LOST' ? 'Sinyal drone terputus' : 'AeroBridge Clean Feed Standby';
    standbyMeta.textContent = `Stream: live/${currentStreamKey} · Tekan H untuk kontrol`;
  }
}

function setHudVisible(visible, scheduleReveal = true) {
  hudVisible = visible;
  hud.hidden = !visible;
  cornerTrigger.hidden = visible;
  if (visible) {
    stage.dataset.idleCursor = 'false';
    clearTimeout(idleTimer);
  } else if (scheduleReveal) {
    scheduleIdleHide();
  } else {
    stage.dataset.idleCursor = 'true';
    cornerTrigger.dataset.visible = 'false';
  }
}

function scheduleIdleHide() {
  clearTimeout(idleTimer);
  if (hudVisible) return;
  stage.dataset.idleCursor = 'false';
  cornerTrigger.dataset.visible = 'true';
  idleTimer = setTimeout(() => {
    if (!hudVisible) {
      stage.dataset.idleCursor = 'true';
      cornerTrigger.dataset.visible = 'false';
    }
  }, 2000);
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

function toggleMute() {
  isMuted = !isMuted;
  player.setMuted(isMuted);
  setButtonContent(btnMute, isMuted ? 'volumeX' : 'volume2', isMuted ? 'Bisu' : 'Suara', 'M');
  btnMute.dataset.active = String(!isMuted);
}

function toggleScale() {
  scaleMode = scaleMode === 'contain' ? 'cover' : 'contain';
  stage.dataset.scale = scaleMode;
  btnScale.textContent = scaleMode === 'contain' ? 'Skala: Fit' : 'Skala: Fill';
}

function toggleStandbyMode() {
  standbyMode = standbyMode === 'black' ? 'slate' : 'black';
  btnStandby.textContent = standbyMode === 'black' ? 'Standby: Hitam' : 'Standby: Slate';
  renderStandbyOverlay();
}

function toggleSafeGuides() {
  showSafeGuides = !showSafeGuides;
  safeGuides.hidden = !showSafeGuides;
  btnSafe.dataset.active = String(showSafeGuides);
}

async function toggleSource() {
  const nextMode = sourceMode === 'phone-hud' ? 'drone' : 'phone-hud';
  const res = await fetch('/api/source/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: nextMode }),
  });
  if (res.ok) {
    const status = await res.json();
    sourceMode = status.sourceMode;
    btnSource.textContent = sourceMode === 'phone-hud' ? 'Sumber: HP HUD' : 'Sumber: Drone';
    lastTally = 'STANDBY';
    handleTelemetry(status.telemetry);
  }
}

async function toggleMirrorCapture() {
  if (player.isMirrorActive()) {
    player.destroy();
    renderStandbyOverlay();
    updateHudText();
    return;
  }
  try {
    const ok = await player.connectScreenMirror();
    if (ok) {
      setButtonContent(btnMirror, 'eyeOff', 'Stop Mirror', 'C');
      renderStandbyOverlay();
      updateHudText();
    }
  } catch {
    // User canceled screen capture picker.
  }
}

function wireUi() {
  setButtonContent(cornerTrigger, 'sliders', 'Kontrol', 'H');
  setButtonContent(btnHideHud, 'eyeOff', 'Sembunyikan', 'H');
  setButtonContent(btnFullscreen, 'maximize', 'Fullscreen', 'F');
  setButtonContent(btnMute, 'volumeX', 'Bisu', 'M');
  setButtonContent(btnMirror, 'smartphone', 'Mirror HP', 'C');
  setButtonContent(btnReconnect, 'refresh', 'Reconnect', 'R');
  setButtonContent(btnBack, 'arrowLeft', 'Control Room');

  cornerTrigger.addEventListener('click', () => setHudVisible(true));
  btnHideHud.addEventListener('click', () => setHudVisible(false));
  btnFullscreen.addEventListener('click', toggleFullscreen);
  btnMute.addEventListener('click', toggleMute);
  btnScale.addEventListener('click', toggleScale);
  btnStandby.addEventListener('click', toggleStandbyMode);
  btnSafe.addEventListener('click', toggleSafeGuides);
  btnSource.addEventListener('click', toggleSource);
  btnMirror.addEventListener('click', toggleMirrorCapture);
  btnReconnect.addEventListener('click', async () => {
    const res = await fetch('/api/status');
    if (!res.ok) return;
    const status = await res.json();
    lastTally = 'STANDBY';
    currentStreamKey = status.streamKey;
    handleTelemetry(status.telemetry);
  });

  window.addEventListener('mousemove', scheduleIdleHide);
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const key = e.key.toLowerCase();
    if (key === 'h') {
      e.preventDefault();
      setHudVisible(!hudVisible);
    } else if (key === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (key === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (key === 'c') {
      e.preventDefault();
      toggleMirrorCapture();
    } else if (key === 'r') {
      e.preventDefault();
      player.connect(currentStreamKey);
    }
  });
}

function handleTelemetry(snap) {
  if (player.isMirrorActive()) {
    return;
  }
  const prevTally = lastTally;
  const prevStream = currentStreamKey;
  lastTally = snap.tally;
  currentStreamKey = snap.streamName || currentStreamKey;
  updateHudText();
  renderStandbyOverlay();

  if (snap.tally === 'ON_AIR' && (prevTally !== 'ON_AIR' || currentStreamKey !== prevStream)) {
    player.connect(currentStreamKey);
  } else if (snap.tally !== 'ON_AIR' && prevTally === 'ON_AIR') {
    player.destroy();
  }
}

async function init() {
  wireUi();
  setHudVisible(false, false);

  const res = await fetch('/api/status');
  const status = await res.json();
  sourceMode = status.sourceMode || 'drone';
  btnSource.textContent = sourceMode === 'phone-hud' ? 'Sumber: HP HUD' : 'Sumber: Drone';
  currentStreamKey = status.streamKey;
  handleTelemetry(status.telemetry);

  const events = new EventSource('/api/events');
  events.addEventListener('telemetry', (ev) => {
    handleTelemetry(JSON.parse(ev.data));
  });
  events.addEventListener('outputs', (ev) => {
    const payload = JSON.parse(ev.data);
    sourceMode = payload.sourceMode || sourceMode;
    btnSource.textContent = sourceMode === 'phone-hud' ? 'Sumber: HP HUD' : 'Sumber: Drone';
  });
}

init();
