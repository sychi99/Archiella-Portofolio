# CUT & PASTE | Live Demo & Portfolio Hub

Self-hosted Live Demo & Portfolio Hub bergaya **paper-collage zine** (berdasarkan `design.md`), dirancang khusus agar ringan di VPS/container **1 vCPU / 5 GiB RAM / 25 GiB Disk**.

## Fitur Utama
- **Zero Dependencies (Node.js murni):** Tidak butuh `npm install` atau Docker berat. Konsumsi RAM ~30 MB dan disk < 1 MB.
- **3 Live Demo Bawaan Siap Pakai:**
  1. `/demos/pomodoro.html` (Skripsi Focus Timer)
  2. `/demos/json-studio.html` (JSON & API Scrapbook + live `/api/status`)
  3. `/demos/budget-calc.html` (Mahasiswa Survival Budget + CSV Export)
- **Real-Time VPS Telemetry (`/api/status`)** & **Live Demo Health Ping (`/api/ping`)**.
- **Guestbook / Catatan Pengunjung (`/api/notes`)** yang tersimpan di `data/notes.json` (dibatasi 50 catatan terbaru agar disk 25 GiB tetap aman).
- **Tambah Demo Langsung dari UI** atau edit manual `data/profile.json` dan `data/projects.json`.

## Cara Menjalankan di Lokal
```bash
node server.js
```
Lalu buka `http://localhost:3000`.

## Cara Deploy ke VPS / Panel Pterodactyl
1. Upload seluruh folder ini (`server.js`, `package.json`, `public/`, `data/`).
2. Pastikan environment Node.js >= 18 tersedia.
3. Jalankan perintah start:
   ```bash
   node server.js
   ```
   Server otomatis membaca environment variable `PORT` atau `SERVER_PORT` (bawaan panel Pterodactyl) dan listen di `0.0.0.0`.
4. Edit `data/profile.json` dan `data/projects.json` untuk mengganti nama, biodata, link GitHub/LinkedIn, serta daftar demo milikmu.
