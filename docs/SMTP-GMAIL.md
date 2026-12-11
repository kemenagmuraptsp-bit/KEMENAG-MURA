# Email PTSP Kemenag Murung Raya

Email pengelola dan pengirim: **kemenagmuraptsp@gmail.com**.

## Penerapan di Vercel

1. Deploy commit ini. Frontend tetap menggunakan Vite; `api/index.ts` menangani API Express. `GET /api/health` harus mengembalikan JSON, bukan HTML.
2. Di Project Settings → Environment Variables, isi `SMTP_CONFIG_SECRET` dengan nilai acak minimal 32 karakter, misalnya hasil `openssl rand -hex 32`. Simpan sebagai secret Production dan Preview sesuai kebutuhan, lalu redeploy. Jangan masukkan nilainya ke repositori. Pertahankan nilainya selama password SMTP tersimpan masih digunakan.
3. Masuk sebagai Super Admin → **Email & SMTP**. Host `smtp.gmail.com`, port `587`, SSL langsung nonaktif (STARTTLS diwajibkan oleh server). Username dan From Email: `kemenagmuraptsp@gmail.com`.
4. Pemilik akun Google mengaktifkan Verifikasi 2 Langkah dan membuat Sandi Aplikasi untuk website ini. Masukkan sandi tersebut langsung ke kolom password SMTP, bukan ke chat atau GitHub. Klik **Kirim Email Uji Coba** dengan tujuan email pengelola.
5. Setelah uji berhasil, centang **Aktifkan Pengiriman Email Otomatis Saat Layanan Selesai** lalu simpan. Uji satu tiket sintetis dan periksa kotak masuk/Spam serta status pengiriman di aplikasi.

Pengiriman tetap nonaktif sampai kredensial tersedia dan diaktifkan oleh pengelola. Tanpa Sandi Aplikasi, pengujian lokal hanya membuktikan API, otorisasi, dan penyimpanan terenkripsi, bukan pengiriman Gmail nyata.

Jika sebelumnya password disimpan tanpa `SMTP_CONFIG_SECRET`, masukkan ulang Sandi Aplikasi setelah secret server diatur; versi ini tidak memakai kunci yang dapat diturunkan dari konfigurasi Firebase publik.

## Alternatif konfigurasi melalui environment server

Gunakan nama variabel di `.env.example`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, dan `SMTP_FROM`. Isi `SMTP_PASS` hanya melalui pengelolaan environment server. Konfigurasi aplikasi aktif didahulukan; environment menjadi fallback. Mengosongkan/nonaktifkan panel tidak mematikan fallback environment yang masih lengkap.

## Pemeriksaan lokal

- `npm run lint`
- `npm run build`
- `node --import tsx --test tests/smtp-api.test.ts`

Referensi: https://vercel.com/docs/frameworks/frontend/vite dan https://developers.google.com/workspace/gmail/imap/imap-smtp
