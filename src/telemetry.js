import { EventEmitter } from 'node:events';
import http from 'node:http';

function fetchSrsJson(httpApiPort, apiPath, agent) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: '127.0.0.1', port: httpApiPort, path: apiPath, agent, timeout: 800 },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('SRS API timeout')));
  });
}

function normalizeActiveStreams(streams) {
  return streams
    .filter((item) => item.publish?.active === true)
    .map((item) => ({
      app: item.app,
      name: item.name,
      resolution: item.video?.width && item.video?.height ? `${item.video.width}x${item.video.height}` : '—',
      bitrateKbps: Number(item.kbps?.recv_30s) || 0,
      videoCodec: item.video?.codec || 'H264',
      audioCodec: item.audio?.codec || 'AAC',
    }));
}

/**
 * Tracks live RTMP tally state, active SRS streams, and telemetry.
 */
export class TelemetryTracker extends EventEmitter {
  constructor({ httpApiPort, appName, streamKey }) {
    super();
    this.httpApiPort = httpApiPort;
    this.appName = appName;
    this.streamKey = streamKey;
    this.tally = 'STANDBY';
    this.publishedAt = null;
    this.lastSample = null;
    this.activeStreams = [];
    this.manualSelection = false;
    this.signalLostTimer = null;
    this.pollTimer = null;
    this.apiAgent = new http.Agent({ keepAlive: true, maxSockets: 2 });
    this.snapshot = this.buildEmptySnapshot();
  }

  buildEmptySnapshot() {
    return {
      tally: this.tally,
      streamName: this.streamKey,
      bitrateKbps: 0,
      fps: 0,
      width: 0,
      height: 0,
      resolution: '—',
      videoCodec: '—',
      audioCodec: '—',
      viewers: 0,
      uptimeSec: 0,
      publishedAt: this.publishedAt,
      activeStreams: this.activeStreams,
      updatedAt: new Date().toISOString(),
    };
  }

  setStreamKey(streamKey, { manual = false } = {}) {
    this.manualSelection = manual;
    this.streamKey = streamKey;
    this.lastSample = null;
    this.tally = 'STANDBY';
    this.publishedAt = null;
    this.snapshot = this.buildEmptySnapshot();
    this.emit('update', this.getSnapshot());
  }

  clearSignalLostTimer() {
    if (this.signalLostTimer) {
      clearTimeout(this.signalLostTimer);
      this.signalLostTimer = null;
    }
  }

  adoptStream(app, stream) {
    const nextApp = app || this.appName;
    const nextStream = stream || this.streamKey;
    const changed = nextApp !== this.appName || nextStream !== this.streamKey;
    this.appName = nextApp;
    this.streamKey = nextStream;
    if (changed) {
      this.emit('stream-adopted', { appName: this.appName, streamKey: this.streamKey });
    }
    return changed;
  }

  handlePublish(payload) {
    this.clearSignalLostTimer();
    const stream = payload?.stream || this.streamKey;
    const app = payload?.app || this.appName;

    if (stream !== this.streamKey && this.tally === 'ON_AIR') {
      return { accepted: true, matchedTarget: false, adopted: false };
    }

    const adopted = stream !== this.streamKey ? this.adoptStream(app, stream) : false;
    this.tally = 'ON_AIR';
    this.publishedAt = Date.now();
    this.lastSample = null;
    this.snapshot = {
      ...this.snapshot,
      tally: 'ON_AIR',
      streamName: this.streamKey,
      publishedAt: this.publishedAt,
      updatedAt: new Date().toISOString(),
    };
    this.emit('update', this.getSnapshot());
    return { accepted: true, matchedTarget: !adopted, adopted };
  }

  handleUnpublish(payload) {
    const stream = payload?.stream || this.streamKey;
    if (stream !== this.streamKey) {
      return;
    }
    this.tally = 'SIGNAL_LOST';
    this.publishedAt = null;
    this.lastSample = null;
    this.snapshot = { ...this.buildEmptySnapshot(), tally: 'SIGNAL_LOST' };
    this.emit('update', this.getSnapshot());

    this.clearSignalLostTimer();
    this.signalLostTimer = setTimeout(() => {
      if (this.tally === 'SIGNAL_LOST') {
        this.tally = 'STANDBY';
        this.snapshot = this.buildEmptySnapshot();
        this.emit('update', this.getSnapshot());
      }
    }, 15000);
  }

  resetToStandby() {
    this.clearSignalLostTimer();
    this.tally = 'STANDBY';
    this.publishedAt = null;
    this.lastSample = null;
    this.activeStreams = [];
    this.snapshot = this.buildEmptySnapshot();
    this.emit('update', this.getSnapshot());
  }

  getSnapshot() {
    return { ...this.snapshot, activeStreams: this.activeStreams.slice() };
  }

  computeBitrateKbps(active, uptimeSec, now) {
    const totalRecvBytes = Number(active.recv_bytes) || 0;
    let bitrateKbps = Number(active.kbps?.recv_30s) || this.snapshot.bitrateKbps || 0;
    if (this.lastSample && now > this.lastSample.ts) {
      const deltaSec = (now - this.lastSample.ts) / 1000;
      const deltaBytes = totalRecvBytes - this.lastSample.recvBytes;
      if (deltaBytes > 0 && deltaSec > 0.2) {
        bitrateKbps = Math.round((deltaBytes * 8) / (deltaSec * 1000));
        this.lastSample = { recvBytes: totalRecvBytes, ts: now };
      }
    } else {
      this.lastSample = { recvBytes: totalRecvBytes, ts: now };
    }
    if (bitrateKbps === 0 && totalRecvBytes > 0) {
      bitrateKbps = Math.round((totalRecvBytes * 8) / (Math.max(1, uptimeSec) * 1000));
    }
    return bitrateKbps;
  }

  async pollOnce() {
    try {
      const data = await fetchSrsJson(this.httpApiPort, '/api/v1/streams/', this.apiAgent);
      const streams = Array.isArray(data?.streams) ? data.streams : [];
      const activeList = streams.filter((item) => item.publish?.active === true);
      const prevSignature = JSON.stringify(this.activeStreams);
      this.activeStreams = normalizeActiveStreams(activeList);

      let active = activeList.find((item) => item.app === this.appName && item.name === this.streamKey);
      if (!active && !this.manualSelection && activeList.length > 0) {
        active = activeList[0];
        this.adoptStream(active.app, active.name);
      }

      if (!active) {
        if (this.tally === 'ON_AIR') {
          this.handleUnpublish({ stream: this.streamKey });
        } else if (JSON.stringify(this.activeStreams) !== prevSignature) {
          this.snapshot = { ...this.snapshot, activeStreams: this.activeStreams };
          this.emit('update', this.getSnapshot());
        }
        return;
      }

      this.clearSignalLostTimer();
      if (!this.publishedAt) this.publishedAt = Date.now();
      this.tally = 'ON_AIR';

      const now = Date.now();
      const uptimeSec = Math.max(0, Math.floor((now - this.publishedAt) / 1000));
      const width = Number(active.video?.width) || 0;
      const height = Number(active.video?.height) || 0;
      const clients = Number(active.clients) || 0;

      this.snapshot = {
        tally: 'ON_AIR',
        streamName: this.streamKey,
        bitrateKbps: this.computeBitrateKbps(active, uptimeSec, now),
        fps: 0,
        width,
        height,
        resolution: width > 0 && height > 0 ? `${width}x${height}` : '—',
        videoCodec: active.video?.codec || 'H264',
        audioCodec: active.audio?.codec || 'AAC',
        viewers: Math.max(0, clients - 1),
        uptimeSec,
        publishedAt: this.publishedAt,
        activeStreams: this.activeStreams,
        updatedAt: new Date().toISOString(),
      };
      this.emit('update', this.getSnapshot());
    } catch {
      // SRS HTTP API unreachable when engine is stopped or restarting.
    }
  }

  startPolling(intervalMs = 1000) {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => this.pollOnce(), intervalMs);
  }

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.clearSignalLostTimer();
    this.apiAgent?.destroy();
  }
}
