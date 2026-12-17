/**
 * Low-latency HTTP-FLV (mpegts.js) & WebRTC WHEP player with local Screen Mirror capture.
 */
export class VideoBridgePlayer {
  constructor({ videoEl, onStateChange, onVideoFps, onDelay }) {
    this.videoEl = videoEl;
    this.onStateChange = onStateChange || (() => {});
    this.onVideoFps = onVideoFps || (() => {});
    this.onDelay = onDelay || (() => {});
    this.preferredProtocol = 'flv';
    this.streamKey = 'drone';
    this.pc = null;
    this.flvPlayer = null;
    this.mirrorStream = null;
    this.activeProtocol = 'idle';
    this.connectToken = 0;
    this.fpsTimer = null;
    this.delayTimer = null;
    this.lastDecodedFrames = 0;
    this.lastFpsCheckAt = 0;
    this.lastFrameAdvanceAt = 0;
    this.lastRtcStats = null;
  }

  isMirrorActive() {
    return Boolean(this.mirrorStream);
  }

  emitState(mode, protocol, error = null) {
    this.activeProtocol = protocol;
    this.onStateChange({ mode, protocol, error });
  }

  setPreferredProtocol(proto) {
    this.preferredProtocol = proto;
  }

  setMuted(muted) {
    this.videoEl.muted = muted;
  }

  startFpsMeter() {
    this.stopFpsMeter();
    const startNow = performance.now();
    this.lastDecodedFrames = 0;
    this.lastFpsCheckAt = startNow;
    this.lastFrameAdvanceAt = startNow;
    this.lastRtcStats = null;
    this.fpsTimer = setInterval(() => {
      const quality = this.videoEl.getVideoPlaybackQuality?.();
      if (!quality) return;
      const now = performance.now();
      const dt = (now - this.lastFpsCheckAt) / 1000;
      const df = quality.totalVideoFrames - this.lastDecodedFrames;
      if (df > 0) this.lastFrameAdvanceAt = now;
      if (dt > 0.3 && df >= 0) {
        this.onVideoFps(Math.round(df / dt));
      }
      this.lastDecodedFrames = quality.totalVideoFrames;
      this.lastFpsCheckAt = now;
    }, 1000);
    this.delayTimer = setInterval(() => {
      this.sampleDelay();
    }, 500);
    this.sampleDelay();
  }

  stopFpsMeter() {
    if (this.fpsTimer) {
      clearInterval(this.fpsTimer);
      this.fpsTimer = null;
    }
    if (this.delayTimer) {
      clearInterval(this.delayTimer);
      this.delayTimer = null;
    }
    this.lastRtcStats = null;
    this.lastFrameAdvanceAt = 0;
    this.onVideoFps(0);
    this.onDelay(null);
  }

  async sampleDelay() {
    if (this.mirrorStream) {
      this.onDelay(0.03);
      return;
    }
    if (this.pc) {
      const rtcDelay = await this.measureWebRtcDelay();
      if (this.pc) this.onDelay(rtcDelay);
      return;
    }
    if (this.flvPlayer) {
      this.onDelay(this.measureFlvDelay(performance.now()));
    }
  }

  measureFlvDelay(now) {
    const { buffered, currentTime } = this.videoEl;
    if (!buffered || buffered.length === 0) return null;
    const bufferDelay = Math.max(0, buffered.end(buffered.length - 1) - currentTime);
    const stallAge = this.lastFrameAdvanceAt > 0 ? now - this.lastFrameAdvanceAt : 0;
    const stallDelay = stallAge > 600 ? stallAge / 1000 : 0;
    return bufferDelay + stallDelay;
  }

  async measureWebRtcDelay() {
    if (!this.pc) return null;
    try {
      const stats = await this.pc.getStats();
      let videoRtp = null;
      let pair = null;
      stats.forEach((report) => {
        if (report.type === 'inbound-rtp' && report.kind === 'video') videoRtp = report;
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated) pair = report;
      });
      if (!videoRtp) return null;

      const jbDelay = Number(videoRtp.jitterBufferDelay) || 0;
      const jbCount = Number(videoRtp.jitterBufferEmittedCount) || 0;
      const decTime = Number(videoRtp.totalDecodeTime) || 0;
      const decFrames = Number(videoRtp.framesDecoded) || 0;

      const prev = this.lastRtcStats;
      const jbAvg =
        prev && jbCount > prev.jbCount
          ? (jbDelay - prev.jbDelay) / (jbCount - prev.jbCount)
          : jbCount > 0
            ? jbDelay / jbCount
            : 0;
      const decAvg =
        prev && decFrames > prev.decFrames
          ? (decTime - prev.decTime) / (decFrames - prev.decFrames)
          : decFrames > 0
            ? decTime / decFrames
            : 0;
      this.lastRtcStats = { jbDelay, jbCount, decTime, decFrames };

      const oneWayNet = pair && Number.isFinite(pair.currentRoundTripTime) ? pair.currentRoundTripTime / 2 : 0;
      return Math.max(0, jbAvg + decAvg + oneWayNet);
    } catch {
      return null;
    }
  }

  cleanupActiveStreams() {
    if (this.pc) {
      try {
        this.pc.ontrack = null;
        this.pc.onconnectionstatechange = null;
        this.pc.close();
      } catch {
        // Ignore peer cleanup errors.
      }
      this.pc = null;
    }

    if (this.flvPlayer) {
      try {
        this.flvPlayer.pause();
        this.flvPlayer.unload();
        this.flvPlayer.detachMediaElement();
        this.flvPlayer.destroy();
      } catch {
        // Ignore mpegts cleanup errors.
      }
      this.flvPlayer = null;
    }

    if (this.mirrorStream) {
      try {
        for (const track of this.mirrorStream.getTracks()) track.stop();
      } catch {
        // Ignore mirror cleanup errors.
      }
      this.mirrorStream = null;
    }

    this.videoEl.playbackRate = 1;
    this.videoEl.srcObject = null;
    this.videoEl.removeAttribute('src');
  }

  destroy() {
    this.connectToken += 1;
    this.stopFpsMeter();
    this.cleanupActiveStreams();
    this.emitState('idle', 'idle', null);
  }

  async connectScreenMirror() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      this.emitState('error', 'Mirror HP', 'Browser tidak mendukung tangkap layar lokal.');
      return false;
    }
    this.connectToken += 1;
    this.cleanupActiveStreams();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 60, max: 60 } },
      audio: false,
    });
    this.mirrorStream = stream;
    const [track] = stream.getVideoTracks();
    if (track) {
      track.addEventListener('ended', () => {
        if (this.mirrorStream === stream) this.destroy();
      });
    }
    this.videoEl.srcObject = stream;
    await this.videoEl.play().catch(() => {});
    this.startFpsMeter();
    this.emitState('playing', 'Mirror HP Lokal', null);
    return true;
  }

  async connect(streamKey) {
    this.streamKey = streamKey || this.streamKey;
    const token = ++this.connectToken;
    this.cleanupActiveStreams();
    this.emitState('connecting', this.preferredProtocol === 'webrtc' ? 'WebRTC' : 'HTTP-FLV', null);

    if (this.preferredProtocol === 'webrtc') {
      try {
        await this.connectWhep(token);
      } catch (err) {
        if (token === this.connectToken) this.emitState('error', 'WebRTC', err.message);
      }
      return;
    }
    await this.connectFlv(token, 0);
  }

  async connectWhep(token) {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('WebRTC tidak tersedia di browser ini.');

    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    const remoteStream = new MediaStream();
    let gotTrack = false;
    const trackPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!gotTrack) reject(new Error('WebRTC WHEP timeout'));
      }, 2600);
      pc.ontrack = (event) => {
        gotTrack = true;
        remoteStream.addTrack(event.track);
        if (this.videoEl.srcObject !== remoteStream) {
          this.videoEl.srcObject = remoteStream;
          this.videoEl.play().catch(() => {});
        }
        clearTimeout(timer);
        resolve();
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          clearTimeout(timer);
          reject(new Error(`WebRTC ${pc.connectionState}`));
        }
      };
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const response = await fetch(`/api/rtc/whep?stream=${encodeURIComponent(this.streamKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp' },
      body: offer.sdp,
    });
    if (!response.ok) throw new Error(`WHEP HTTP ${response.status}`);
    const answerSdp = await response.text();
    if (!answerSdp.includes('v=')) throw new Error('WHEP SDP answer tidak valid');
    if (token !== this.connectToken) return;

    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    await trackPromise;
    if (token === this.connectToken) {
      this.startFpsMeter();
      this.emitState('playing', 'WebRTC', null);
    }
  }

  async connectFlv(token, attempt) {
    const mpegts = window.mpegts;
    if (!mpegts || !mpegts.isSupported()) {
      this.emitState('error', 'HTTP-FLV', 'Browser tidak mendukung MSE HTTP-FLV.');
      return;
    }
    this.cleanupActiveStreams();
    if (token !== this.connectToken) return;

    const flvUrl = `${window.location.origin}/api/flv/${encodeURIComponent(this.streamKey)}.flv?t=${Date.now()}`;
    const player = mpegts.createPlayer(
      { type: 'flv', isLive: true, url: flvUrl },
      {
        enableWorker: true,
        enableStashBuffer: true,
        stashInitialSize: 128,
        lazyLoad: false,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 4,
        autoCleanupMinBackwardDuration: 2,
        liveSync: true,
        liveSyncMaxLatency: 0.85,
        liveSyncTargetLatency: 0.35,
        liveSyncPlaybackRate: 1.08,
        liveBufferLatencyChasing: true,
        liveBufferLatencyChasingOnPaused: true,
        liveBufferLatencyMaxLatency: 1.8,
        liveBufferLatencyMinRemain: 0.45,
      },
    );

    this.flvPlayer = player;
    player.attachMediaElement(this.videoEl);

    player.on(mpegts.Events.ERROR, (type, detail) => {
      if (token !== this.connectToken) return;
      if (attempt < 2) {
        setTimeout(() => {
          if (token === this.connectToken) this.connectFlv(token, attempt + 1);
        }, 900);
        return;
      }
      this.emitState('error', 'HTTP-FLV', `${type}: ${detail}`);
    });

    player.on(mpegts.Events.MEDIA_INFO, () => {
      if (token === this.connectToken) {
        if (!this.fpsTimer) this.startFpsMeter();
        this.emitState('playing', 'HTTP-FLV', null);
      }
    });

    player.load();
    await this.videoEl.play().catch(() => {});
    if (token === this.connectToken) {
      this.startFpsMeter();
      this.emitState('playing', 'HTTP-FLV', null);
    }
  }
}
