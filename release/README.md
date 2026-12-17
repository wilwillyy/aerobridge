# AeroBridge v1.0.0 — Rilis Perdana Siap Pakai 1-Klik (Mac & Windows)

**AeroBridge** adalah aplikasi lokal 1-klik untuk **macOS Intel** dan **Windows 10/11 (64-bit)** yang mengubah siaran **Custom RTMP** dari drone **DJI Mini 2** menjadi tampilan layar penuh bersih (**Clean Feed HDMI**) maupun feed stabil untuk **VLC**, **OBS Studio**, dan **vMix** dalam satu jaringan Wi-Fi lokal — tanpa internet dan tanpa perlu membuka Terminal/CMD.

## Fitur Utama di Rilis v1.0.0

1. **Server RTMP Lokal Berbasis Native `ossrs/srs` (Tanpa Internet)**
   - Menerima stream Custom RTMP langsung dari aplikasi DJI Fly (`rtmp://<IP-LAN>:1935/live/drone`) di jaringan router Wi-Fi yang sama.
   - Berjalan lokal sepenuhnya di laptop/PC Mac atau Windows tanpa layanan cloud.
2. **Paket 1-Klik Plug & Play (Mac & Windows)**
   - **Windows (`AeroBridge.vbs` / `Stop AeroBridge.vbs`):** Langsung menjalankan Node.js, SRS, dan membuka Control Room di browser tanpa jendela CMD/Terminal, disertai skrip `Izinkan Firewall Windows.bat`.
   - **macOS (`AeroBridge.app` / `Stop AeroBridge.app`):** Aplikasi bundle siap klik dengan bundel Node.js & binary `ossrs/srs` di dalamnya.
3. **Tampilan Clean Feed HDMI untuk TV & Video Mixer**
   - Halaman output layar penuh bebas bingkai browser (tombol `F` untuk fullscreen, `H` untuk tampil/sembunyikan HUD kontrol), siap disalurkan lewat HDMI ke mixer/proyektor/TV.
4. **Output MPEG-TS Anti-Freeze & Playlist VLC**
   - Relay output untuk **VLC**, **OBS Studio**, dan **vMix** agar video drone tidak macet (*freeze*) saat diterima aplikasi broadcast di komputer lain dalam jaringan yang sama.
5. **Mode Full Layar HP (HUD DJI Fly)**
   - Mendukung siaran layar HP penuh (ikon baterai, ketinggian, jarak, peta mini) lewat Screen Broadcast RTMP atau tangkapan lokal (**Tangkap Mirror HP**).
6. **QR Code, Auto-Update IP LAN & Telemetri Live (Termasuk Delay)**
   - Scan QR Code dari HP untuk mengisi URL RTMP lebih cepat, deteksi otomatis perubahan IP Wi-Fi laptop, serta panel telemetri real-time (**Bitrate masuk**, **Frame rate**, **Resolusi**, **Durasi live**, dan **Delay** dalam hitungan detik).

---

## Download Paket Siap Pakai (1-Klik)

| Sistem Operasi | File Download | Ukuran | Launcher 1-Klik | SHA-256 |
| --- | --- | --- | --- | --- |
| **Windows 10 / 11 (64-bit)** | [AeroBridge-Windows.zip](AeroBridge-Windows.zip) | 99.0 MiB (`103,821,798` byte) | `AeroBridge.vbs` *(stop: `Stop AeroBridge.vbs`)* | `fb0a5fc36abf5bb9036b42f7767f20f45f3739351ede74f59905e595f9cee45f` |
| **macOS Intel (`x86_64`)** | [AeroBridge-Mac.zip](AeroBridge-Mac.zip) | 51.8 MiB (`54,288,245` byte) | `AeroBridge.app` *(stop: `Stop AeroBridge.app`)* | `4b0143fbb133e71cf8f18664df73e2950f983ef69f1fe304e821e769c1b0204f` |

## Catatan Penting untuk Pemula

- **Windows:** Pada pemakaian pertama, klik kanan **`Izinkan Firewall Windows.bat`** → **Run as administrator** agar Windows Firewall mengizinkan trafik RTMP dari DJI Mini 2.
- **Mac:** Jika muncul peringatan Gatekeeper saat membuka pertama kali, klik kanan **`AeroBridge.app`** → **Open** → **Open**. Untuk Output MPEG-TS Anti-Freeze, pastikan `ffmpeg` tersedia (`brew install ffmpeg`).
- Kedua paket sudah menyertakan **Node.js** dan **ossrs/srs** di dalamnya, sehingga tidak perlu instalasi Node.js maupun mengetik perintah Terminal/CMD.
