import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_PORT = Number(process.env.PORT) || 3840;

export function parsePidText(raw) {
  const digits = String(raw || '').trim().match(/^\d+$/);
  if (!digits) return null;
  const pid = Number(digits[0]);
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
}

export function isStatusRunning(payload) {
  return payload?.engine?.state === 'running';
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function probeControlStatus(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/api/status', timeout: 800 },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            resolve(null);
            return;
          }
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            resolve({ engine: { state: 'unknown' } });
          }
        });
      },
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

function openBrowserUrl(url) {
  const child = spawn('cmd.exe', ['/c', 'start', '', url], {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();
}

function showWindowsMessage(title, message, isError = false) {
  const icon = isError ? 'Error' : 'Information';
  const safeTitle = String(title).replace(/'/g, "''");
  const safeMsg = String(message).replace(/'/g, "''");
  const psScript = [
    'Add-Type -AssemblyName PresentationFramework;',
    `[System.Windows.MessageBox]::Show('${safeMsg}', '${safeTitle}', 'OK', '${icon}') | Out-Null`,
  ].join(' ');
  execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psScript], {
    windowsHide: true,
  });
}

function runHiddenExec(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, () => resolve());
  });
}

async function startDesktopApp(appDir, port) {
  const url = `http://127.0.0.1:${port}`;
  const existing = await probeControlStatus(port);
  if (existing) {
    openBrowserUrl(url);
    return;
  }

  const serverScript = path.join(appDir, 'src', 'server.js');
  const logPath = path.join(appDir, 'aerobridge.log');
  const pidPath = path.join(appDir, '.aerobridge.pid');

  if (!fs.existsSync(serverScript)) {
    showWindowsMessage('AeroBridge', `File tidak ditemukan: ${serverScript}`, true);
    process.exitCode = 1;
    return;
  }

  const logFd = fs.openSync(logPath, 'w');
  const serverChild = spawn(process.execPath, [serverScript], {
    cwd: appDir,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', logFd, logFd],
  });
  fs.closeSync(logFd);
  serverChild.unref();

  fs.writeFileSync(pidPath, `${serverChild.pid}\n`, 'utf8');

  let httpReady = false;
  for (let i = 0; i < 48; i += 1) {
    const status = await probeControlStatus(port);
    if (status) {
      httpReady = true;
      break;
    }
    await delay(250);
  }

  if (!httpReady) {
    showWindowsMessage('AeroBridge Gagal Start', `Server lokal tidak merespons. Cek log di:\n${logPath}`, true);
    process.exitCode = 1;
    return;
  }

  for (let i = 0; i < 16; i += 1) {
    const status = await probeControlStatus(port);
    if (isStatusRunning(status)) break;
    await delay(250);
  }

  openBrowserUrl(url);
}

async function stopDesktopApp(appDir, port) {
  const pidPath = path.join(appDir, '.aerobridge.pid');
  if (fs.existsSync(pidPath)) {
    const pid = parsePidText(fs.readFileSync(pidPath, 'utf8'));
    if (pid) {
      await runHiddenExec('taskkill.exe', ['/PID', String(pid), '/T', '/F']);
    }
    fs.rmSync(pidPath, { force: true });
  }

  const psStop = [
    `$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue;`,
    'if ($c) { $c | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }',
    "Get-Process -Name srs -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
  ].join(' ');
  await runHiddenExec('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psStop]);
  showWindowsMessage('AeroBridge', 'Server AeroBridge & engine SRS sudah dimatikan.', false);
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const action = (process.argv[2] || 'start').toLowerCase();
  const appDir = path.resolve(path.dirname(process.argv[1]), '..');
  if (action === 'stop') {
    stopDesktopApp(appDir, DEFAULT_PORT);
  } else {
    startDesktopApp(appDir, DEFAULT_PORT);
  }
}
