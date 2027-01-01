# Saksama

**Satu kesempatan. Periksa dengan saksama.**

Saksama adalah agen AI yang membantu driver ojol memeriksa bukti dan menyiapkan satu-satunya kesempatan banding saat akunnya kena sanksi. Dibuat untuk Tech League 2026, cabang Software Development.

> Status: kerangka awal (fase 0). Fitur di bawah ini adalah rencana dan sedang dibangun.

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
| `DAILY_AI_CALL_LIMIT` | Batas panggilan AI per hari |
| `CRON_SECRET` | Teks acak untuk melindungi tugas pembersihan harian |

## Memulai

1. `npm install`
2. Salin `.env.example` menjadi `.env.local`, lalu isi nilainya.
3. Di Supabase, buka SQL Editor. Jalankan `supabase/migrations/0001_init.sql`, lalu `0002_storage.sql`.
4. `npm run dev`, lalu buka http://localhost:3000
5. Buka http://localhost:3000/api/health. Hasil yang benar: `{"database":"ok","ai":"configured"}`

Menjalankan pemeriksaan: `npm run check`. Uji tampilan: `npx playwright install chromium`, lalu `npm run test:e2e`.

Uji baca bukti dengan Gemini asli: `npm run test:live`. Perlu kunci di `.env.local` dan memakai kuota: 7 panggilan, lalu 21 lagi jika putaran pertama benar. Gambar yang lolos di putaran pertama disimpan di `.live/`, jadi uji berikutnya melanjutkan dari sana. Tiga putaran terakhir selalu memanggil model sendiri dan menyimpan kemajuannya masing-masing, jadi bisa dilanjutkan di hari lain saat kuota harian habis. Hapus `.live/` untuk mulai dari awal. Hasil uji dicatat di `docs/test-results.md`. Gambar bukti sementara dibuat dengan `npm run evidence` (lihat `evidence/README.md`).

## Contoh penggunaan

Akan diisi setelah kasus Budi berjalan (fase 3).

## Akun demo

Tidak perlu login. Setiap pengunjung mendapat sesi demo sendiri.

## Lisensi dan ucapan terima kasih

Lisensi: belum ditentukan oleh tim.

Kode dibantu oleh Claude Code. Fitur AI memakai Gemini. Semua data adalah data tiruan, dan OjekNusa adalah platform fiktif.
