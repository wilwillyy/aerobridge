import { setButtonContent } from './icons.js';

export function formatUptime(totalSec) {
  const sec = Math.max(0, Number(totalSec) || 0);
  const hh = String(Math.floor(sec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatTallyText(tally) {
  if (tally === 'ON_AIR') return 'On air';
  if (tally === 'SIGNAL_LOST') return 'Signal lost';
  return 'Standby';
}

export function formatDelaySeconds(delaySec) {
  if (delaySec === null || delaySec === undefined || !Number.isFinite(delaySec)) {
    return '—';
  }
  const clamped = Math.max(0, delaySec);
  return clamped >= 10 ? clamped.toFixed(1) : clamped.toFixed(2);
}

export function classifyDelayLevel(delaySec) {
  if (delaySec === null || delaySec === undefined || !Number.isFinite(delaySec)) {
    return 'idle';
  }
  if (delaySec < 1.0) return 'good';
  if (delaySec <= 2.5) return 'warn';
  return 'high';
}

export function renderEngineView(el, engine) {
  el.engineBadge.dataset.state = engine.state;
  const labelMap = {
    running: `SRS aktif (PID ${engine.pid || '—'})`,
    starting: 'Memulai SRS...',
    stopped: 'SRS berhenti',
    error: 'SRS error',
  };
  el.engineLabel.textContent = labelMap[engine.state] || engine.state;

  const isRunning = engine.state === 'running';
  setButtonContent(el.engineToggleBtn, 'power', isRunning ? 'Stop SRS' : 'Start SRS');
  el.engineToggleBtn.classList.toggle('btn-danger', isRunning);

  el.engineErrorAlert.hidden = !engine.lastError;
  if (engine.lastError) el.engineErrorAlert.textContent = engine.lastError;
}

export function renderLogsView(el, logs) {
  if (!Array.isArray(logs) || logs.length === 0) {
    el.logsDrawer.textContent = 'Belum ada log SRS.';
    return;
  }
  el.logsDrawer.textContent = logs.map((l) => `[${l.source}] ${l.line}`).join('\n');
  el.logsDrawer.scrollTop = el.logsDrawer.scrollHeight;
}

export function renderPortsView(el, ports) {
  const nodes = ports.map((portInfo) => {
    const item = document.createElement('div');
    item.className = 'port-item';
    const portLabel = document.createElement('span');
    portLabel.className = 'mono';
    portLabel.textContent = `${portInfo.port}/${portInfo.protocol}`;
    const statusSpan = document.createElement('span');
    statusSpan.className = 'port-status';
    statusSpan.dataset.status = portInfo.status;
    statusSpan.textContent =
      portInfo.status === 'conflict'
        ? `Bentrok (${portInfo.error || 'dipakai'})`
        : portInfo.status === 'in_use_by_srs'
          ? 'Aktif'
          : 'Siap';
    item.append(portLabel, statusSpan);
    return item;
  });
  el.portsList.replaceChildren(...nodes);
}

export function renderActiveStreamsView(el, activeStreams, currentStreamKey, onSelectStream) {
  if (!Array.isArray(activeStreams) || activeStreams.length === 0) {
    if (el.activeStreamsList.dataset.signature !== '') {
      el.activeStreamsList.dataset.signature = '';
      el.activeStreamsBar.hidden = true;
      el.activeStreamsList.replaceChildren();
    }
    return;
  }
  const signature = `${currentStreamKey}|${activeStreams.map((s) => `${s.app}/${s.name}:${s.resolution}`).join(',')}`;
  if (el.activeStreamsList.dataset.signature === signature) return;
  el.activeStreamsList.dataset.signature = signature;
  el.activeStreamsBar.hidden = false;
  const chips = activeStreams.map((stream) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stream-chip mono';
    btn.dataset.selected = String(stream.name === currentStreamKey);
    const dot = document.createElement('span');
    dot.className = 'stream-chip-dot';
    const label = document.createElement('span');
    label.textContent = `${stream.app}/${stream.name} · ${stream.resolution}`;
    btn.append(dot, label);
    btn.addEventListener('click', () => onSelectStream(stream.name));
    return btn;
  });
  el.activeStreamsList.replaceChildren(...chips);
}

export function applyOutputsView(el, out, droneStreamKey, sourceMode) {
  if (droneStreamKey) {
    el.streamKeyInput.value = droneStreamKey;
  }
  if (sourceMode) {
    const activeMode = sourceMode === 'phone-hud' ? 'phone-hud' : 'drone';
    for (const btn of el.sourceButtons) {
      btn.setAttribute('aria-selected', String(btn.dataset.sourceMode === activeMode));
    }
    el.ingestDroneCard.hidden = activeMode !== 'drone';
    el.ingestPhoneCard.hidden = activeMode !== 'phone-hud';
  }
  el.djiRtmpUrl.textContent = out.djiFly.rtmpUrl;
  el.phoneRtmpUrl.textContent = out.phoneHud.rtmpUrl;
  el.phoneServerUrl.textContent = out.phoneHud.serverUrl;
  el.phoneStreamKey.textContent = out.phoneHud.streamKey;
  el.vlcTsUrl.textContent = out.vlc.mpegTsUrl;
  el.vlcFlvUrl.textContent = out.vlc.httpFlvUrl;
  el.vlcRtmpUrl.textContent = out.vlc.rtmpUrl;
  el.obsTsUrl.textContent = out.obs.mpegTsUrl;
  el.obsFlvUrl.textContent = out.obs.httpFlvUrl;
  el.obsRtmpUrl.textContent = out.obs.rtmpUrl;
  el.vmixTsUrl.textContent = out.vmix.mpegTsUrl;
  el.vmixFlvUrl.textContent = out.vmix.httpFlvUrl;
  el.vmixRtmpUrl.textContent = out.vmix.rtmpUrl;
}
