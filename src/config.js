import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
export const RUNTIME_DIR = path.join(ROOT_DIR, '.srs-runtime');
export const SRS_WORKDIR = path.join(RUNTIME_DIR, 'srs', 'trunk');

/**
 * Resolves the native SRS executable path across macOS/Linux and Windows.
 * @param {string} [workDir]
 * @param {string} [platform]
 * @returns {string}
 */
export function resolveSrsBinPath(workDir = SRS_WORKDIR, platform = process.platform) {
  if (platform === 'win32') {
    const objsExe = path.join(workDir, 'objs', 'srs.exe');
    if (fs.existsSync(objsExe)) return objsExe;
    const rootExe = path.join(workDir, 'srs.exe');
    if (fs.existsSync(rootExe)) return rootExe;
    return objsExe;
  }
  return path.join(workDir, 'objs', 'srs');
}

export const SRS_BIN_PATH = resolveSrsBinPath();
export const SRS_HTML_DIR = path.join(SRS_WORKDIR, 'objs', 'nginx', 'html');
export const SRS_RUNTIME_CONF_PATH = path.join(RUNTIME_DIR, 'srs.runtime.conf');
export const BUNDLED_FFMPEG_PATH = path.join(
  ROOT_DIR,
  'runtime',
  'ffmpeg',
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);

export const DEFAULT_CONFIG = {
  controlPort: Number(process.env.PORT) || 3840,
  rtmpPort: Number(process.env.SRS_RTMP_PORT) || 1935,
  httpFlvPort: Number(process.env.SRS_HTTP_PORT) || 8080,
  httpApiPort: Number(process.env.SRS_API_PORT) || 1985,
  rtcUdpPort: Number(process.env.SRS_RTC_PORT) || 8000,
  appName: 'live',
  defaultStreamKey: 'drone',
};

const STREAM_KEY_RE = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * Validates and normalizes a stream key from user input or SRS webhook payload.
 * @param {string} rawKey
 * @returns {string|null}
 */
export function sanitizeStreamKey(rawKey) {
  if (typeof rawKey !== 'string') {
    return null;
  }
  const trimmed = rawKey.trim();
  if (!STREAM_KEY_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}
