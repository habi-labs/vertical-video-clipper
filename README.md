# TechReview Clipper 9:16

Aplikasi web *client-side* untuk mengubah video horizontal/biasa menjadi konten vertikal **9:16 (`1080 × 1920`)** yang siap untuk TikTok, Instagram Reels, dan YouTube Shorts — berjalan sepenuhnya di browser tanpa server, database, atau API key.

## Fitur Utama

- **Video Input**: Drag & drop atau pilih file video (`MP4`, `WebM`, `MOV`, `MKV` sesuai dukungan codec browser) dengan informasi nama file, durasi, resolusi, dan ukuran file.
- **Vertical Canvas 9:16 (`1080 × 1920`)**: Crop proporsional (*aspect-preserving*) tanpa *stretching*.
- **Framing 9:16**: Slider posisi horizontal `0% — 100%` beserta preset cepat **Kiri** (`15%`), **Tengah** (`50%`), dan **Kanan** (`85%`).
- **Video Trimmer**: Atur waktu `Mulai` dan `Selesai` (detik), tombol bantu dari posisi *playhead*, highlight rentang trim di seekbar, dan validasi durasi otomatis.
- **Caption & Auto Subtitle Editor**:
  - **Caption Statis**: Teks caption tunggal dengan *auto text wrapping* dan pengaturan lebar area teks (`40% — 95%`).
  - **Auto Subtitle (Transkrip)**: Tempel transkrip teks biasa (otomatis dibagi ke durasi clip) atau format timestamp (`00:00 - 00:03 Teks`), lengkap dengan editor waktu & teks per baris.
  - **Kustomisasi Tampilan**: Pilihan font (`Inter`, `Poppins`, `Montserrat`, `Roboto`, `Bebas Neue`, `Anton`, `Impact`, `Arial`), ukuran (`24px — 120px`), warna teks, ukuran & warna outline, background (`None`, `Solid`, `Semi Transparan` + opacity), text alignment (`Left`, `Center`, `Right`), serta preset & slider posisi.
- **Live Preview & Preview Clip**: Kontrol Play/Pause, seekbar interaktif, serta tombol **Preview Clip** yang memutar dari waktu mulai hingga berhenti otomatis di waktu selesai.
- **Export WebM + Audio**: Rendering real-time menggunakan HTML5 Canvas (`captureStream`), Web Audio API, dan `MediaRecorder` menjadi file `.webm`.
- **Mode Terang & Gelap**: Tampilan minimalis dengan toggle tema gelap/terang yang tersimpan di `localStorage`, serta tata letak responsif untuk desktop dan mobile.

## Struktur File

```text
├── index.html       # Halaman utama aplikasi
├── styles.css       # Variabel tema gelap/terang & styling slider/scrollbar
└── js/
    ├── state.js     # State aplikasi, referensi DOM, dan utilitas
    ├── audio.js     # Pipeline Web Audio API untuk sinkronisasi audio
    ├── renderer.js  # Crop 9:16, text wrapping, dan rendering caption/subtitle
    ├── export.js    # Perekaman Canvas + Audio ke WebM (MediaRecorder)
    └── app.js       # Validasi trim, playback loop, subtitle parser, & event UI
```

## Cara Menjalankan

Buka langsung `index.html` di browser modern (Chrome, Edge, atau Firefox), atau jalankan static server lokal:

```bash
# Menggunakan Node.js
npx serve .

# Atau menggunakan Python
python -m http.server 8080
```

## Catatan Browser

- Export video menggunakan `MediaRecorder` (`video/webm` VP9/VP8 + Opus) secara *real-time* di browser; dukungan codec dan sinkronisasi audio bergantung pada kemampuan browser yang digunakan.
- Karena menggunakan Tailwind CSS CDN dan Google Fonts, diperlukan koneksi internet saat memuat tampilan pertama kali.
