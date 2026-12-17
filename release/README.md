# AeroBridge v1.0.1 — Perbaikan Delay & Anti Patah-Patah (Mac & Windows)

## Apa Saja yang Diperbaiki di v1.0.1

Rilis ini fokus memangkas latensi siaran (*delay*) dan menghilangkan video patah-patah (*stuttering*) pada jalur RTMP → SRS → Player / Output:

1. **Perbaikan Konfigurasi SRS `play {}` & Header Decoder (`src/srs-config.js`)**
   - Memindahkan `time_jitter off;` ke dalam blok `play {}` agar benar-benar aktif bersama `mix_correct on` (sebelumnya koreksi timestamp 250ms masih aktif karena berada di luar scope `play {}`).
   - Menambahkan `reduce_sequence_header on;` agar header H.264/AAC yang dikirim berulang oleh DJI Mini 2 tidak terus me-reset decoder MSE.
   - Mengatur `gop_cache off`, `mw_latency 30`, `queue_length 6`, dan `send_min_interval 0` untuk mengurangi tumpukan buffer lama tanpa membuang GOP saat Wi-Fi mengalami jitter sesaat.

2. **Player Browser Smooth Low-Latency + Web Worker (`public/js/player.js`)**
   - Memindahkan proses demuxing `mpegts.js` ke **Web Worker terpisah** (`enableWorker: true`) agar tidak membebani thread UI utama.
   - Menyeimbangkan buffer player ke profil *smooth low-latency*: `enableStashBuffer: true` (`128 KB`), pengejaran delay halus via `liveSync` (`1.08x`, target `0.35 dtk`, max `0.85 dtk`), dan batas *hard-seek* darurat `1.8 dtk` (menghindari stutter akibat player kehabisan buffer).
   - Mereset `playbackRate = 1` secara otomatis saat stream berhenti/reconnect dan mencegah reset ganda pada meter FPS.

3. **Relay MPEG-TS Anti-Freeze & Socket NoDelay (`src/ts-relay.js`, `src/routes.js`, `src/outputs.js`)**
   - Menambahkan flag low-latency FFmpeg (`-fflags +nobuffer+genpts+discardcorrupt`, `-flags low_delay`, `-probesize 262144`, `-analyzeduration 1000000`, `-flush_packets 1`, `-max_delay 0`) agar output untuk VLC/OBS/vMix langsung mengalir cepat tanpa buffering berlebih.
   - Mengaktifkan `setNoDelay(true)` (mematikan Nagle TCP buffer), `res.flushHeaders()`, `agent: false` pada proxy HTTP-FLV/MPEG-TS, serta memperbaiki event lifecycle disconnect ke `req.on('aborted')` + `res.on('close')`.
   - Menyetel network caching playlist VLC ke `250 ms`.

4. **Eliminasi Banjir Log Polling & Rebuild DOM (`src/telemetry.js`, `src/srs-manager.js`, `src/server.js`, `public/js/dom-views.js`)**
   - Menggunakan HTTP Keep-Alive `http.Agent` untuk polling statistik SRS internal.
   - Menyaring spam log polling `127.0.0.1` (`isNoisyPollLogLine`), melakukan throttle broadcast log SSE tiap `500 ms`, dan caching signature DOM daftar stream aktif agar browser tidak me-rebuild tombol terus-menerus setiap detik.

5. **Panduan Setelan Encoder HUD (`src/outputs.js`, `public/index.html`)**
   - Menambahkan rekomendasi setelan encoder untuk mode Full Layar HP (Larix Screencaster / PRISM Live / Moblin): **Keyframe Interval = `1 detik`**, **B-Frames = `OFF`**, **`30 fps`**.

---

## Download Paket Siap Pakai (1-Klik)

| Sistem Operasi | File Download | Ukuran | Launcher 1-Klik | SHA-256 |
| --- | --- | --- | --- | --- |
| **Windows 10 / 11 (64-bit)** | [AeroBridge-Windows.zip](AeroBridge-Windows.zip) | 99.0 MiB (`103,823,375` byte) | `AeroBridge.vbs` *(stop: `Stop AeroBridge.vbs`)* | `1060d541c752cb5e7eaaf1d6735940c372ed4255939b999c375fa5e843c4f8b2` |
| **macOS Intel (`x86_64`)** | [AeroBridge-Mac.zip](AeroBridge-Mac.zip) | 51.8 MiB (`54,289,822` byte) | `AeroBridge.app` *(stop: `Stop AeroBridge.app`)* | `ddccd9cc48b29365117b2a3bd48556e911512014e74f217798922689128dfa7f` |

## Catatan Penggunaan Singkat
- **Windows:** Pada pemakaian pertama, klik kanan **`Izinkan Firewall Windows.bat`** → **Run as administrator** agar Windows Firewall mengizinkan trafik RTMP dari DJI Mini 2.
- **Mac:** Jika muncul peringatan Gatekeeper saat membuka pertama kali, klik kanan **`AeroBridge.app`** → **Open** → **Open**. Untuk Output MPEG-TS Anti-Freeze, pastikan `ffmpeg` tersedia (`brew install ffmpeg`).
- **Tips Wi-Fi 5 GHz:** Jika memakai router Wi-Fi 5 GHz (terutama Channel 149–161), atur frekuensi drone DJI Fly ke **2.4 GHz** (atau sambungkan laptop via kabel LAN) agar sinyal remote OcuSync 5.8 GHz tidak bertabrakan dengan Wi-Fi router.
