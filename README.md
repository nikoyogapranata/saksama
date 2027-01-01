# Saksama

**Satu kesempatan. Periksa dengan saksama.**

Saksama adalah agen AI yang membantu driver ojol memeriksa bukti dan menyiapkan satu-satunya kesempatan banding saat akunnya kena sanksi. Dibuat untuk Tech League 2026, cabang Software Development.

> Status: fase 3. Kasus Budi berjalan dari membaca bukti sampai balasan simulasi. Kasus contoh lain sedang dibangun.

## Fitur utama

- Membaca surat sanksi dan mencari batas waktu banding
- Mencocokkan foto, chat, lokasi, dan log panggilan dalam satu garis waktu
- Menunjukkan bukti yang kurang atau bertentangan
- Menulis draf banding yang setiap klaimnya tertaut ke bukti
- Mengirim hanya setelah driver menyetujui isi yang persis sama

## Teknologi

Next.js, TypeScript, Tailwind CSS, Supabase (Postgres dan penyimpanan berkas), Vercel AI SDK, Gemini, Zod, Vitest, Playwright, Vercel.

## Prasyarat

- Node.js 22 atau lebih baru
- Akun Supabase
- Kunci API Gemini

## Variabel lingkungan

| Nama | Isi |
|---|---|
| `SUPABASE_URL` | Alamat proyek Supabase |
| `SUPABASE_SECRET_KEY` | Kunci rahasia Supabase (`sb_secret_...`) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Kunci API Gemini |
| `AI_MODEL` | Nama model, contoh `gemini-3.5-flash-lite` |
| `AI_FALLBACK_MODEL` | Model cadangan, contoh `gemini-3.1-flash-lite` |
| `DAILY_AI_CALL_LIMIT` | Batas panggilan AI per hari untuk setiap model, contoh `450` |
| `AI_MODE` | Wajib `live` di Vercel dan untuk `npm run start`. Kosongkan saat pengembangan |
| `CRON_SECRET` | Teks acak untuk melindungi tugas pembersihan harian |

## Memulai

1. `npm install`
2. Salin `.env.example` menjadi `.env.local`, lalu isi nilainya.
3. Di Supabase, buka SQL Editor. Jalankan `supabase/migrations/0001_init.sql`, `0002_storage.sql`, `0003_cases.sql`, `0004_upload_limit.sql`, `0005_checks.sql`, dan `0006_appeal.sql`, sesuai urutan.
4. `npm run samples` untuk mengunggah gambar contoh satu kali.
5. `npm run dev`, lalu buka http://localhost:3000
6. Buka http://localhost:3000/api/health. Hasil yang benar: `{"database":"ok","ai":"configured"}`

Menjalankan pemeriksaan: `npm run check`. Uji tampilan: `npx playwright install chromium`, lalu `npm run test:e2e`. Uji tampilan memakai database sementara di memori, bukan Supabase asli.

Saat pengembangan dan pengujian biasa, aplikasi memakai model tiruan, bukan Gemini. Untuk satu kali cek dengan Gemini asli, isi `AI_MODE=live` di `.env.local`, lalu kosongkan lagi setelah selesai.

Perintah yang memakai kuota Gemini (perlu kunci di `.env.local`):

- `npm run capture`: membaca gambar 01 sampai 07 satu kali dengan `AI_FALLBACK_MODEL` satu pilihan langkah berikutnya, dan satu draf banding, lalu menyimpan jawaban yang benar di `src/data/`. Paling sedikit 9 panggilan. Kalau terhenti, jalankan lagi. Perintah ini melanjutkan dari gambar terakhir.
- `npm run test:live`: membaca semua gambar Budi tiga kali dengan `AI_MODEL`, paling sedikit 21 panggilan. Setiap putaran menyimpan kemajuannya di `.live/`, jadi bisa dilanjutkan di hari lain. Hasil uji dicatat di `docs/test-results.md`.

Gambar bukti sementara dibuat dengan `npm run evidence` (lihat `evidence/README.md`).

## Contoh penggunaan

1. Di halaman awal, tekan "Coba kasus Budi". Saksama membaca enam gambar dan menemukan bahwa nama gedung belum terlihat.
2. Tekan "Tambah bukti", lalu "Pakai foto contoh". Penilaian berubah dari Belum jelas menjadi Kuat.
3. Tekan "Tulis banding". Tekan satu bagian surat untuk melihat buktinya.
4. Tekan "Setujui dan kirim", lalu "Ya, kirim". Banding hanya bisa dikirim satu kali.
5. Tekan "Majukan waktu simulasi" dua kali untuk melihat balasan. Balasan berasal dari aturan tetap, bukan AI.

## Akun demo

Tidak perlu login. Setiap pengunjung mendapat sesi demo sendiri.

## Lisensi dan ucapan terima kasih

Lisensi: belum ditentukan oleh tim.

Kode dibantu oleh Claude Code. Fitur AI memakai Gemini. Semua data adalah data tiruan, dan OjekNusa adalah platform fiktif.
