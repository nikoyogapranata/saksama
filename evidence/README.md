# Bukti tiruan

Simpan gambar bukti tiruan di folder ini, satu folder untuk setiap kasus.

```
budi/01-surat-sanksi.png
budi/02-riwayat-pesanan.png
budi/03-riwayat-lokasi.png
budi/04-log-panggilan.png
budi/05-foto-satpam.jpg       (jam 12.36 terlihat, nama gedung TIDAK terlihat)
budi/06-chat.png
budi/07-foto-gedung.jpg       (nama gedung terlihat, ditambahkan belakangan)
```

- Format JPG, PNG, atau WebP. Maksimal 5 MB per gambar.
- Jam, nomor pesanan, dan nama gedung harus sama dengan kasus di `SPEC.md` bagian 2.
- Jangan tulis tanggal lengkap di gambar. Tulis jamnya saja, karena tanggal kasus dibuat otomatis saat demo dimulai.
- Jangan pakai nama, wajah, nomor telepon, chat, atau logo asli.

## Mengganti gambar sementara

Gambar yang ada sekarang adalah gambar sementara buatan `npm run evidence`.

1. Timpa berkasnya dengan gambar baru. Nama berkas harus tetap sama.
2. Jika nomor pesanan, nama, atau jamnya berbeda, ubah juga `case.json` di folder kasus itu. Kode tidak perlu diubah.
3. Jalankan `npm run samples` untuk mengunggah gambar baru dan memperbarui daftarnya. Lalu jalankan `npm run capture`, karena hasil baca lama tidak berlaku untuk gambar baru.
4. `npm run evidence` tidak menimpa gambar yang sudah ada. Untuk membuat ulang semuanya: `npm run evidence -- --force`.

`case.json` berisi data kasus dan fakta yang seharusnya terbaca. Isinya tidak pernah dikirim ke AI.
