import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { writeSrsRuntimeConfig } from './srs-config.js';

const MAX_LOG_LINES = 100;

const NOISY_POLL_LOG_RE =
  /GET http:\/\/127\.0\.0\.1:|resource\(HttpConn\)|client disconnect peer\. ret=1007|clear zombies=/;

/**
 * Filters high-frequency localhost HTTP API polling chatter from SRS console logs
 * so SSE log updates don't saturate Node/browser event loops every second.
 * @param {string} line
 * @returns {boolean}
 */
export function isNoisyPollLogLine(line) {
  return NOISY_POLL_LOG_RE.test(String(line || ''));
}

/**
 * Probes SRS HTTP API readiness without external dependencies.
 * @param {number} httpApiPort
 * @returns {Promise<boolean>}
 */
function probeSrsApi(httpApiPort) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: '127.0.0.1',
        port: httpApiPort,
        path: '/api/v1/versions',
        timeout: 400,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Manages the lifecycle of the native ossrs/srs process.
 */
export class SrsManager extends EventEmitter {
  /**
   * @param {object} opts
   * @param {string} opts.binPath
   * @param {string} opts.workDir
   * @param {string} opts.confPath
   * @param {string} opts.htmlDir
   * @param {number} opts.controlPort
   * @param {number} opts.rtmpPort
   * @param {number} opts.httpFlvPort
   * @param {number} opts.httpApiPort
   * @param {number} opts.rtcUdpPort
   */
  constructor(opts) {
    super();
    this.opts = opts;
    this.proc = null;
    this.state = 'stopped';
    this.startedAt = null;
    this.lastError = null;
    this.logs = [];
    this.stopping = false;
  }

  binaryExists() {
    return fs.existsSync(this.opts.binPath);
  }

  appendLog(source, chunk) {
    const clean = String(chunk).replace(/\u001b\[[0-9;]*m/g, '');
    const lines = clean
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    let appended = 0;
    for (const line of lines) {
      if (source === 'srs' && isNoisyPollLogLine(line)) continue;
      this.logs.push({
        ts: new Date().toISOString(),
        source,
        line,
      });
      appended += 1;
      if (this.logs.length > MAX_LOG_LINES) {
        this.logs.shift();
      }
    }
    if (appended > 0) {
      this.emit('log');
    }
  }

  getState() {
    return {
      state: this.state,
      pid: this.proc ? this.proc.pid : null,
      startedAt: this.startedAt,
      lastError: this.lastError,
      binaryExists: this.binaryExists(),
      binPath: this.opts.binPath,
    };
  }

  getLogs() {
    return this.logs.slice();
  }

  async start(lanIp) {
    if (this.proc && (this.state === 'running' || this.state === 'starting')) {
      return this.getState();
    }

    if (!this.binaryExists()) {
      this.state = 'error';
      this.lastError = `Binary SRS tidak ditemukan di ${this.opts.binPath}. Jalankan npm run setup:srs.`;
      this.emit('state', this.getState());
      throw new Error(this.lastError);
    }

    this.state = 'starting';
    this.lastError = null;
    this.stopping = false;
    this.emit('state', this.getState());

    await writeSrsRuntimeConfig(this.opts.confPath, {
      lanIp,
      controlPort: this.opts.controlPort,
      rtmpPort: this.opts.rtmpPort,
      httpFlvPort: this.opts.httpFlvPort,
      httpApiPort: this.opts.httpApiPort,
      rtcUdpPort: this.opts.rtcUdpPort,
      htmlDir: this.opts.htmlDir,
      workDir: this.opts.workDir,
    });

    const confArg = path.relative(this.opts.workDir, this.opts.confPath) || this.opts.confPath;
    const child = spawn(this.opts.binPath, ['-c', confArg], {
      cwd: this.opts.workDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.proc = child;
    child.stdout.on('data', (d) => this.appendLog('srs', d));
    child.stderr.on('data', (d) => this.appendLog('srs-err', d));

    child.on('error', (err) => {
      this.lastError = err.message;
      this.state = 'error';
      this.proc = null;
      this.startedAt = null;
      this.emit('state', this.getState());
    });

    child.on('exit', (code, signal) => {
      const wasStopping = this.stopping;
      this.proc = null;
      this.startedAt = null;
      this.stopping = false;
      if (wasStopping || code === 0) {
        this.state = 'stopped';
      } else {
        this.state = 'error';
        this.lastError = `SRS berhenti (code=${code}, signal=${signal || 'none'})`;
      }
      this.appendLog('supervisor', `SRS exited (code=${code}, signal=${signal || 'none'})`);
      this.emit('state', this.getState());
    });

    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (!this.proc) {
        throw new Error(this.lastError || 'SRS gagal dijalankan.');
      }
      const ready = await probeSrsApi(this.opts.httpApiPort);
      if (ready) {
        this.state = 'running';
        this.startedAt = new Date().toISOString();
        this.appendLog('supervisor', `SRS running (pid=${child.pid}, candidate=${lanIp})`);
        this.emit('state', this.getState());
        return this.getState();
      }
      await delay(150);
    }

    await this.stop();
    this.state = 'error';
    this.lastError = 'SRS timeout saat menunggu HTTP API :1985 siap.';
    this.emit('state', this.getState());
    throw new Error(this.lastError);
  }

  async stop() {
    const child = this.proc;
    if (!child) {
      this.state = 'stopped';
      this.startedAt = null;
      this.emit('state', this.getState());
      return this.getState();
    }

    this.stopping = true;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill errors if process already exited.
        }
        resolve();
      }, 2500);

      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });

      try {
        if (process.platform === 'win32') {
          child.kill();
        } else {
          child.kill('SIGTERM');
        }
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });

    return this.getState();
  }

  async restart(lanIp) {
    await this.stop();
    return this.start(lanIp);
  }
}
