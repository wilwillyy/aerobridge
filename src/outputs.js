/**
 * Builds structured output URLs and field setup notes for DJI Fly, Phone HUD,
 * Clean Feed HDMI, VLC Media Player, OBS Studio, and vMix.
 * @param {object} opts
 */
export function buildOutputs({
  lanIp,
  rtmpPort,
  httpFlvPort,
  httpApiPort,
  controlPort,
  appName,
  streamKey,
  droneStreamKey = streamKey,
  phoneHudStreamKey = 'phone-hud',
}) {
  const rtmpServer = `rtmp://${lanIp}:${rtmpPort}/${appName}`;
  const activeRtmpUrl = `${rtmpServer}/${streamKey}`;
  const httpFlvUrl = `http://${lanIp}:${httpFlvPort}/${appName}/${streamKey}.flv`;
  const mpegTsUrl = `http://${lanIp}:${controlPort}/api/ts/${streamKey}.ts`;
  const localHttpFlvUrl = `http://127.0.0.1:${httpFlvPort}/${appName}/${streamKey}.flv`;
  const whepUrl = `http://${lanIp}:${httpApiPort}/rtc/v1/whep/?app=${appName}&stream=${streamKey}`;
  const cleanFeedUrl = `http://127.0.0.1:${controlPort}/output`;
  const cleanFeedLanUrl = `http://${lanIp}:${controlPort}/output`;

  return {
    djiFly: {
      rtmpUrl: `${rtmpServer}/${droneStreamKey}`,
      serverUrl: rtmpServer,
      streamKey: droneStreamKey,
      note: 'Masuk ke DJI Fly > Settings > Transmission > Live Streaming Platform > Custom RTMP.',
    },
    phoneHud: {
      rtmpUrl: `${rtmpServer}/${phoneHudStreamKey}`,
      serverUrl: rtmpServer,
      streamKey: phoneHudStreamKey,
      mpegTsUrl: `http://${lanIp}:${controlPort}/api/ts/${phoneHudStreamKey}.ts`,
      note: 'Jangan tempel di DJI Fly (DJI Fly hanya mengirim kamera bersih). Gunakan aplikasi Screen Broadcast RTMP (Larix Screencaster / PRISM Live / Moblin) di HP, atur Keyframe Interval = 1 detik dan B-Frames = OFF agar delay minimal, lalu buka DJI Fly.',
    },
    cleanFeed: {
      localUrl: cleanFeedUrl,
      lanUrl: cleanFeedLanUrl,
      whepUrl,
      note: 'Buka di monitor HDMI eksternal lalu tekan F untuk Fullscreen dan H untuk toggle HUD.',
    },
    vlc: {
      mpegTsUrl,
      httpFlvUrl,
      rtmpUrl: activeRtmpUrl,
      localHttpFlvUrl,
      m3uPath: '/api/outputs/vlc.m3u',
      cliHint: `vlc --network-caching=250 "${mpegTsUrl}"`,
      note: 'Gunakan URL MPEG-TS Anti-Freeze (paling stabil untuk DJI Mini 2 di VLC), atau buka file .m3u.',
    },
    obs: {
      mpegTsUrl,
      httpFlvUrl,
      rtmpUrl: activeRtmpUrl,
      note: 'Add Media Source > Matikan Local File > Tempel MPEG-TS Anti-Freeze (atau HTTP-FLV). Aktifkan Hardware Decoding.',
    },
    vmix: {
      mpegTsUrl,
      httpFlvUrl,
      rtmpUrl: activeRtmpUrl,
      note: 'Add Input > Stream / SRT > pilih MPEG-TS / Transport Stream HTTP dengan URL MPEG-TS di atas dari PC Windows pada LAN yang sama.',
    },
  };
}

/**
 * Generates an M3U playlist file for one-click playback in VLC.
 * @param {ReturnType<typeof buildOutputs>} outputs
 * @returns {string}
 */
export function buildVlcPlaylist(outputs) {
  return [
    '#EXTM3U',
    '#EXTINF:-1,AeroBridge (MPEG-TS Anti-Freeze)',
    '#EXTVLCOPT:network-caching=250',
    outputs.vlc.mpegTsUrl,
    '#EXTINF:-1,AeroBridge (HTTP-FLV Direct)',
    '#EXTVLCOPT:network-caching=250',
    outputs.vlc.httpFlvUrl,
    '#EXTINF:-1,AeroBridge (RTMP Fallback)',
    '#EXTVLCOPT:network-caching=250',
    outputs.vlc.rtmpUrl,
    '',
  ].join('\n');
}
