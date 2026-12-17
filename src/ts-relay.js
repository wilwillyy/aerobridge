import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { BUNDLED_FFMPEG_PATH } from './config.js';

function resolveFfmpegBin() {
  const candidates = [
    process.env.FFMPEG_PATH,
    BUNDLED_FFMPEG_PATH,
    '/usr/local/bin/ffmpeg',
    '/opt/homebrew/bin/ffmpeg',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
}

/**
 * Builds FFmpeg arguments for zero-reencode, ultra-low-latency MPEG-TS remuxing.
 * @param {string} inputUrl
 * @returns {string[]}
 */
export function buildFfmpegTsArgs(inputUrl) {
  return [
    '-loglevel',
    'error',
    '-fflags',
    '+nobuffer+genpts+discardcorrupt',
    '-flags',
    'low_delay',
    '-probesize',
    '262144',
    '-analyzeduration',
    '1000000',
    '-i',
    inputUrl,
    '-c:v',
    'copy',
    '-c:a',
    'copy',
    '-bsf:v',
    'h264_mp4toannexb',
    '-mpegts_flags',
    '+resend_headers',
    '-flush_packets',
    '1',
    '-max_delay',
    '0',
    '-muxdelay',
    '0',
    '-muxpreload',
    '0',
    '-f',
    'mpegts',
    'pipe:1',
  ];
}

/**
 * Remuxes SRS HTTP-FLV live stream into a monotonic MPEG-TS stream using FFmpeg
 * with zero video/audio re-encoding so VLC, OBS, and vMix never freeze on DJI A/V timestamps.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ httpFlvPort: number, appName: string, streamKey: string }} opts
 */
export function proxyBroadcastMpegTs(req, res, { httpFlvPort, appName, streamKey }) {
  const inputUrl = `http://127.0.0.1:${httpFlvPort}/${appName}/${streamKey}.flv`;
  const ff = spawn(resolveFfmpegBin(), buildFfmpegTsArgs(inputUrl), {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      ff.kill('SIGTERM');
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      try {
        ff.kill('SIGKILL');
      } catch {
        // Ignore if already exited.
      }
    }, 1000);
    timer.unref();
  };

  res.socket?.setNoDelay?.(true);
  res.writeHead(200, {
    'Content-Type': 'video/mp2t',
    'Cache-Control': 'no-store',
  });
  res.flushHeaders?.();

  ff.stdout.pipe(res);
  ff.on('error', () => cleanup());
  ff.on('exit', () => {
    closed = true;
    if (!res.writableEnded) {
      res.end();
    }
  });
  req.on('aborted', cleanup);
  res.on('close', cleanup);
}
