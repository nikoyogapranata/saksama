# Saksama

**Satu kesempatan. Periksa dengan saksama.**

Saksama adalah agen AI yang membantu driver ojol memeriksa bukti dan menyiapkan satu-satunya kesempatan banding saat akunnya kena sanksi. Dibuat untuk Tech League 2026, cabang Software Development.

> Status: fase 2. Membaca dan memeriksa bukti sudah berjalan. Menulis dan mengirim banding sedang dibangun.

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
| `AI_MODEL` | Nama model, contoh `gemini-3.6-flash` |
| `AI_FALLBACK_MODEL` | Model cadangan, contoh `gemini-3.8-flash` |
| `DAILY_AI_CALL_LIMIT` | Batas panggilan AI per hari untuk setiap model, contoh `18` |
| `AI_MODE` | Wajib `live` di Vercel dan untuk `npm run start`. Kosongkan saat pengembangan |
| `CRON_SECRET` | Teks acak untuk melindungi tugas pembersihan harian |

## Memulai

1. `npm install`
2. Salin `.env.example` menjadi `.env.local`, lalu isi nilainya.
3. Di Supabase, buka SQL Editor. Jalankan `supabase/migrations/0001_init.sql`, `0002_storage.sql`, `0003_cases.sql`, `0004_upload_limit.sql`, dan `0005_checks.sql`, sesuai urutan.
4. `npm run samples` untuk mengunggah gambar contoh satu kali.
5. `npm run dev`, lalu buka http://localhost:3000
6. Buka http://localhost:3000/api/health. Hasil yang benar: `{"database":"ok","ai":"configured"}`

Menjalankan pemeriksaan: `npm run check`. Uji tampilan: `npx playwright install chromium`, lalu `npm run test:e2e`. Uji tampilan memakai database sementara di memori, bukan Supabase asli.

Saat pengembangan dan pengujian biasa, aplikasi memakai model tiruan, bukan Gemini. Untuk satu kali cek dengan Gemini asli, isi `AI_MODE=live` di `.env.local`, lalu kosongkan lagi setelah selesai.

Perintah yang memakai kuota Gemini (perlu kunci di `.env.local`):

- `npm run capture`: membaca gambar 01 sampai 07 satu kali dengan `AI_FALLBACK_MODEL` dan satu pilihan langkah berikutnya, lalu menyimpan jawaban yang benar di `src/data/`. Paling sedikit 8 panggilan. Kalau terhenti, jalankan lagi. Perintah ini melanjutkan dari gambar terakhir.
- `npm run test:live`: membaca semua gambar Budi tiga kali dengan `AI_MODEL`, paling sedikit 21 panggilan. Setiap putaran menyimpan kemajuannya di `.live/`, jadi bisa dilanjutkan di hari lain. Hasil uji dicatat di `docs/test-results.md`.

Gambar bukti sementara dibuat dengan `npm run evidence` (lihat `evidence/README.md`).

## Contoh penggunaan

Akan diisi setelah kasus Budi berjalan (fase 3).

## Akun demo

Tidak perlu login. Setiap pengunjung mendapat sesi demo sendiri.

## Lisensi dan ucapan terima kasih

Lisensi: belum ditentukan oleh tim.

Kode dibantu oleh Claude Code. Fitur AI memakai Gemini. Semua data adalah data tiruan, dan OjekNusa adalah platform fiktif.
