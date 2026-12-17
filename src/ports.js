import net from 'node:net';
import dgram from 'node:dgram';

/**
 * Probes whether a TCP port can be bound on all local interfaces.
 * @param {number} port
 * @returns {Promise<{ available: boolean, error: string|null }>}
 */
export function checkTcpPort(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', (err) => {
      resolve({ available: false, error: err.code || err.message });
    });
    tester.once('listening', () => {
      tester.close(() => resolve({ available: true, error: null }));
    });
    tester.listen(port, '0.0.0.0');
  });
}

/**
 * Probes whether a UDP port can be bound on all local interfaces.
 * @param {number} port
 * @returns {Promise<{ available: boolean, error: string|null }>}
 */
export function checkUdpPort(port) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    socket.once('error', (err) => {
      try {
        socket.close();
      } catch {
        // Ignore close error after failed bind.
      }
      resolve({ available: false, error: err.code || err.message });
    });
    socket.bind(port, '0.0.0.0', () => {
      socket.close(() => resolve({ available: true, error: null }));
    });
  });
}

/**
 * Inspects all ports required by SRS when the engine is stopped.
 * When SRS is already running under AeroBridge, marks SRS-owned ports as active.
 * @param {{ rtmpPort: number, httpFlvPort: number, httpApiPort: number, rtcUdpPort: number }} config
 * @param {{ srsRunning?: boolean }} [options]
 * @returns {Promise<Array<{ port: number, protocol: string, service: string, status: string, available: boolean, error: string|null }>>}
 */
export async function checkAllPorts(config, options = {}) {
  const srsRunning = Boolean(options.srsRunning);
  const targets = [
    { port: config.rtmpPort, protocol: 'TCP', service: 'RTMP Ingest & Pull', probe: checkTcpPort },
    { port: config.httpFlvPort, protocol: 'TCP', service: 'HTTP-FLV Remux', probe: checkTcpPort },
    { port: config.httpApiPort, protocol: 'TCP', service: 'SRS API & WebRTC WHEP', probe: checkTcpPort },
    { port: config.rtcUdpPort, protocol: 'UDP', service: 'WebRTC Media', probe: checkUdpPort },
  ];

  const results = [];
  for (const target of targets) {
    if (srsRunning) {
      results.push({
        port: target.port,
        protocol: target.protocol,
        service: target.service,
        status: 'in_use_by_srs',
        available: true,
        error: null,
      });
      continue;
    }

    const res = await target.probe(target.port);
    results.push({
      port: target.port,
      protocol: target.protocol,
      service: target.service,
      status: res.available ? 'free' : 'conflict',
      available: res.available,
      error: res.error,
    });
  }
  return results;
}
