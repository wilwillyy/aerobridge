import os from 'node:os';

const WINDOWS_WIFI_RE = /^(wi-fi|wireless|wlan)/i;
const WINDOWS_ETH_RE = /^(ethernet|local area connection)/i;
const VIRTUAL_IFACE_RE =
  /^(utun|awdl|llw|tun|tap|vethernet|vmware|virtualbox|vbox|hyper-v|wsl|tailscale|zerotier|radmin|loopback)/i;

/**
 * Classifies a macOS or Windows network interface name into a readable hardware label.
 * @param {string} name
 * @returns {string}
 */
function classifyInterfaceKind(name) {
  if (name === 'en0' || WINDOWS_WIFI_RE.test(name)) {
    return 'Wi-Fi / Primary';
  }
  if (name.startsWith('en') || WINDOWS_ETH_RE.test(name)) {
    return 'Ethernet / LAN';
  }
  if (name.startsWith('bridge')) {
    return 'Bridge';
  }
  if (VIRTUAL_IFACE_RE.test(name)) {
    return 'Virtual / VPN';
  }
  return 'LAN';
}

/**
 * Scores interfaces so physical RFC1918 LAN adapters sort ahead of VPN/virtual ones.
 * @param {{ name: string, address: string }} iface
 * @returns {number}
 */
function scoreInterface(iface) {
  let score = 0;
  if (iface.name === 'en0' || WINDOWS_WIFI_RE.test(iface.name)) {
    score += 100;
  } else if (WINDOWS_ETH_RE.test(iface.name)) {
    score += 90;
  } else if (iface.name.startsWith('en')) {
    score += 80;
  } else if (VIRTUAL_IFACE_RE.test(iface.name) || /wsl|virtual|vmware|vbox|hyper-v/i.test(iface.name)) {
    score -= 50;
  }

  if (iface.address.startsWith('192.168.')) {
    score += 30;
  } else if (iface.address.startsWith('10.')) {
    score += 20;
  } else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(iface.address)) {
    score += 15;
  }

  return score;
}

/**
 * Discovers active non-internal IPv4 network interfaces on the host Mac.
 * @param {Record<string, os.NetworkInterfaceInfo[]>} [rawInterfaces]
 * @returns {Array<{ name: string, address: string, netmask: string, kind: string }>}
 */
export function listLanInterfaces(rawInterfaces = os.networkInterfaces()) {
  const results = [];

  for (const [name, entries] of Object.entries(rawInterfaces || {})) {
    if (!Array.isArray(entries)) {
      continue;
    }
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) {
        continue;
      }
      if (entry.address.startsWith('169.254.')) {
        continue;
      }
      results.push({
        name,
        address: entry.address,
        netmask: entry.netmask || '255.255.255.0',
        kind: classifyInterfaceKind(name),
      });
    }
  }

  results.sort((a, b) => scoreInterface(b) - scoreInterface(a));
  return results;
}

/**
 * Selects the best default LAN IPv4 address for DJI Fly RTMP ingest and WebRTC candidate.
 * @param {Array<{ address: string }>} interfaces
 * @returns {{ address: string, isLoopbackFallback: boolean }}
 */
export function pickDefaultLanIp(interfaces) {
  if (Array.isArray(interfaces) && interfaces.length > 0) {
    return {
      address: interfaces[0].address,
      isLoopbackFallback: false,
    };
  }
  return {
    address: '127.0.0.1',
    isLoopbackFallback: true,
  };
}
