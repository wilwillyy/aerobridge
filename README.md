# AeroBridge — Live Streaming DJI Mini 2 ke TV / HDMI Mixer, VLC, OBS & vMix (Tanpa Internet)

**AeroBridge** adalah aplikasi 1-klik untuk **Windows** dan **Mac** yang mengubah siaran **Custom RTMP** dari drone **DJI Mini 2** menjadi tampilan layar penuh bersih (**Clean Feed HDMI**) atau input kamera untuk **VLC**, **OBS Studio**, dan **vMix** lewat jaringan Wi-Fi lokal — **tanpa perlu kuota internet** dan **tanpa perlu buka Terminal/CMD**.

---

## Video APPS & Tutorial Pemula

> Klik gambar di bawah untuk memutar video langsung di GitHub (format 16:9, dilengkapi suara panduan Bahasa Indonesia).

### 1. Video APPS Singkat
[![Video APPS AeroBridge](assets/promo-poster.jpg)](assets/aerobridge-promo-github-16x9.mp4)

- Tonton / unduh langsung: [assets/aerobridge-promo-github-16x9.mp4](assets/aerobridge-promo-github-16x9.mp4)

### 2. Tutorial Koneksi Lengkap untuk Pemula (107 detik)
[![Video Tutorial Koneksi AeroBridge](assets/tutorial-poster.jpg)](assets/aerobridge-tutorial-github-16x9.mp4)

- Tonton / unduh langsung: [assets/aerobridge-tutorial-github-16x9.mp4](assets/aerobridge-tutorial-github-16x9.mp4)

---

## Download Aplikasi Siap Pakai (1-Klik)

Tidak perlu install Node.js, FFmpeg, atau aplikasi tambahan apa pun. Pilih dan langsung download sesuai komputer Anda dari **[Halaman Releases GitHub](https://github.com/wilwillyy/aerobridge/releases/latest)**:

| Sistem Operasi | Link Download Langsung (GitHub Releases) | File di Repo (`release/`) | Cara Buka |
| --- | --- | --- | --- |
| **Windows 10 / 11 (64-bit)** | [Download AeroBridge-Windows.zip](https://github.com/wilwillyy/aerobridge/releases/latest/download/AeroBridge-Windows.zip) | [release/AeroBridge-Windows.zip](release/AeroBridge-Windows.zip) | Ekstrak ZIP → Klik 2x `AeroBridge.vbs` |
| **macOS Intel (`x86_64`)** | [Download AeroBridge-Mac.zip](https://github.com/wilwillyy/aerobridge/releases/latest/download/AeroBridge-Mac.zip) | [release/AeroBridge-Mac.zip](release/AeroBridge-Mac.zip) | Ekstrak ZIP → Klik 2x `AeroBridge.app` |

Daftar lengkap file rilis & kode verifikasi SHA-256 tersedia di [release/README.md](release/README.md).

---

## Alat yang Perlu Disiapkan

1. **Drone DJI Mini 2 + Remote + HP** dengan aplikasi **DJI Fly**.
2. **1 Router Wi-Fi Tambahan (Disarankan 5 GHz)** — tidak perlu kartu SIM atau paket internet. Router ini cukup menyala untuk menghubungkan semua perangkat di satu ruangan/lokasi.
3. **1 Laptop/PC (Mac atau Windows)** untuk menjalankan AeroBridge dan disambungkan ke TV / Video Mixer (via kabel HDMI) atau OBS/vMix.

> **Penting:** Hindari memakai **Hotspot HP** sebagai penghubung antara Mac/Windows dan perangkat lain, karena fitur keamanan Hotspot HP sering memblokir komunikasi antarperangkat (*client isolation*). Gunakan **router Wi-Fi** agar koneksi stabil dan terbaca lancar.

---

## Cara Pakai di Windows (Langkah demi Langkah)

1. Download [AeroBridge-Windows.zip](release/AeroBridge-Windows.zip).
2. Klik kanan file ZIP tersebut → pilih **Extract All...** → klik **Extract**.
3. Buka folder **`AeroBridge-Windows`**.
4. **Khusus pemakaian pertama kali:** klik kanan file **`Izinkan Firewall Windows.bat`** → pilih **Run as administrator** → klik **Yes**, lalu tekan tombol apa saja setelah selesai. *(Langkah ini memastikan Windows mengizinkan sinyal video dari HP masuk ke komputer.)*
5. Klik dua kali **`AeroBridge.vbs`**.
   - Tunggu sekitar 2–3 detik. Tidak ada jendela hitam/CMD yang mengganggu — browser akan langsung terbuka ke halaman **AeroBridge Control Room** (`http://127.0.0.1:3840`).
6. **Untuk mematikan aplikasi setelah selesai:** klik dua kali **`Stop AeroBridge.vbs`**.

---

## Cara Pakai di Mac (Langkah demi Langkah)

1. Download [AeroBridge-Mac.zip](release/AeroBridge-Mac.zip).
2. Klik dua kali **`AeroBridge-Mac.zip`** agar otomatis terekstrak menjadi folder **`AeroBridge-Mac`**.
3. Buka folder **`AeroBridge-Mac`**, lalu klik dua kali **`AeroBridge.app`**.
   - Jika muncul peringatan keamanan macOS saat pertama kali dibuka: **klik kanan `AeroBridge.app` → pilih Open → klik Open**.
4. Browser akan langsung terbuka ke halaman **AeroBridge Control Room** (`http://127.0.0.1:3840`).
5. **Untuk mematikan aplikasi setelah selesai:** klik dua kali **`Stop AeroBridge.app`**.

*(Catatan: untuk fitur Output MPEG-TS Anti-Freeze di Mac, pastikan `ffmpeg` tersedia atau install via `brew install ffmpeg`.)*

---

## Cara Menyambungkan Drone DJI Mini 2

1. Sambungkan **HP pilot** dan **Laptop/PC** ke **Wi-Fi Router** yang sama.
2. Nyalakan drone & remote DJI Mini 2, lalu buka aplikasi **DJI Fly**.
3. Masuk ke menu **Settings (titik tiga kanan atas) → Transmission → Live Streaming Platform → Custom RTMP**.
4. Pada layar **AeroBridge** di laptop/PC, cukup **scan QR Code** dari HP atau ketik manual alamat **Full RTMP URL** yang tampil (contoh: `rtmp://192.168.0.100:1935/live/drone`).
5. Tekan **Start** di DJI Fly. Dalam 1–2 detik, indikator di AeroBridge berubah menjadi **On air** dan gambar drone langsung muncul!

---

## Fitur Utama & Output Siaran

- **Clean Feed HDMI (Layar Penuh Bersih untuk Video Mixer / TV):**
  Klik tombol **Buka Clean Feed HDMI** di pojok kanan atas, arahkan jendela ke layar monitor/HDMI mixer, lalu tekan **`F`** untuk layar penuh tanpa bingkai browser. Tekan **`H`** jika ingin memunculkan tombol kontrol HUD.
- **VLC / OBS Studio / vMix:**
  Salin alamat **MPEG-TS (Anti-Freeze)** dari tab **VLC**, **OBS**, atau **vMix** di sisi kanan layar. URL ini sudah distabilkan agar video DJI Mini 2 tidak macet (*freeze*) di komputer lain dalam router yang sama.
- **Mode Full Layar HP (HUD DJI Fly):**
  Ingin menampilkan layar HP lengkap (ikon baterai, ketinggian, jarak, peta mini)? Pilih tab **Full Layar HP (HUD)** lalu kirim siaran layar HP menggunakan aplikasi Screen Broadcast RTMP (*Larix Screencaster / PRISM Live / Moblin*), atau hubungkan layar HP ke laptop lalu klik **Tangkap Mirror HP (Lokal)**.
- **Indikator Telemetri Lengkap + Delay (`dtk`):**
  Pantau **Bitrate masuk** (`kbps`), **Frame rate** (`fps`), **Resolusi**, **Durasi live**, dan **Delay** (dalam hitungan detik — hijau `< 1.00 dtk`, kuning `1.00–2.50 dtk`, merah `> 2.50 dtk`).
- **Auto Update IP LAN:**
  Jika laptop/PC berpindah ke Wi-Fi lain, alamat IP di AeroBridge otomatis diperbarui tanpa perlu atur ulang manual.

---

## Tanya Jawab Pemula (FAQ)

- **Apakah perlu paket data / kuota internet saat live?**
  **Tidak perlu.** Router Wi-Fi hanya dipakai sebagai jembatan jaringan lokal antara HP drone, laptop, dan komputer OBS/vMix.
- **Kenapa komputer Windows lain tidak bisa membuka link AeroBridge?**
  1. Pastikan kedua komputer terhubung ke **Wi-Fi router yang sama** (jangan gunakan Hotspot HP).
  2. Jangan mengetik `127.0.0.1` di komputer lain — gunakan **IP LAN** laptop host yang tampil di bagian atas layar AeroBridge (misalnya `192.168.0.100:3840`).
  3. Di PC penerima/host Windows, pastikan sudah menjalankan **`Izinkan Firewall Windows.bat`** sekali sebagai Administrator.
- **Apakah aman? Adakah data yang dikirim ke internet?**
  Semua video diproses **100% lokal** di jaringan Anda. Tidak ada upload ke cloud, tidak ada akun login, dan tidak ada API eksternal.

---

<details>
<summary>Untuk Developer: Menjalankan dari Source Code</summary>

Prasyarat: Node.js 20+ dan FFmpeg.

```bash
npm install
npm run setup:srs   # Khusus macOS/Linux untuk compile native ossrs/srs
npm test            # Jalankan unit & integration tests
npm start           # Jalankan Control Server di http://127.0.0.1:3840
```

</details>
