# Penyimpanan berkas tugas

## Konfigurasi Google Drive

Unggahan SIASAT disimpan sebagai file privat di My Drive akun Google yang mengizinkan aplikasi. Gunakan akun Google yang sudah ada untuk membuat project di Google Cloud Console; tidak perlu mendaftar paket Cloud berbayar untuk mulai memakai Drive API pada kuota standar. Backend mengakses Drive dengan OAuth refresh token dan scope `https://www.googleapis.com/auth/drive.file`; jangan memasukkan kredensial ke frontend atau variabel `VITE_*`.

1. Aktifkan Google Drive API pada Google Cloud project dan buat OAuth client tipe Web.
2. Siapkan OAuth consent dan OAuth client tipe Web; dapatkan refresh token offline untuk akun Drive pemilik berkas dengan scope `drive.file`.
3. Isi `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, dan `GOOGLE_DRIVE_REFRESH_TOKEN` di environment backend.
4. Pemindaian ClamAV dikendalikan oleh `ASSIGNMENT_CLAMSCAN_ENABLED` dan nonaktif secara default. Untuk backend lokal tanpa scanner, biarkan `false`. Saat deploy, pasang ClamAV di host backend, pastikan `clamscan` dapat dijalankan oleh proses PHP, lalu set `ASSIGNMENT_CLAMSCAN_ENABLED=true`; jika binary berbeda, isi `ASSIGNMENT_CLAMSCAN_BINARY`.
5. Jalankan migrasi backend. Batas PDF/DOC/DOCX/PPT/PPTX 50 MB, gambar 20 MB, dan MP4 500 MB.

> Refresh token adalah rahasia. Jangan commit `.env`, token, atau file OAuth client ke repository. Rotasi token jika pernah terekspos.

## Alur dan batas akses

- Drive API membuat file privat dan SIASAT tidak membuat izin `anyone` atau membagikan file ke email umum.
- Preview dan unduh melalui endpoint backend yang perlu token SIASAT. Mahasiswa hanya dapat membuka pengumpulannya sendiri dan harus masih terdaftar pada KST terkonfirmasi; dosen hanya dapat membuka pengumpulan di kelas yang diampu.
- PDF/DOC/DOCX/PPT/PPTX dibatasi 50 MB; JPG/JPEG/PNG/WebP 20 MB; MP4 500 MB. File dikirim per potongan 4 MiB ke sesi resumable Drive; URI upload hanya disimpan di cache backend.
- Ekstensi dan MIME diperiksa sebelum upload. Sesudah upload, signature file diperiksa; PDF yang memuat JavaScript, Launch, atau lampiran tertanam dan dokumen Office bermacro ditolak; gambar dibatasi dimensinya. Aksi pembuka PDF (`OpenAction`) yang hanya mengatur halaman awal tidak ditolak sendiri. Jika `ASSIGNMENT_CLAMSCAN_ENABLED=true`, ClamAV wajib berhasil memindai; jika scanner gagal atau tidak tersedia, file dihapus dari Drive dan pengumpulan ditolak. Saat pemindaian nonaktif, pemeriksaan malware dilewati.
- Sesi upload dibatasi 10 permintaan per menit, potongan 150 per menit per pengguna/IP. Reverse proxy perlu mengizinkan body request sedikit di atas 4 MiB.
- Pemindaian file akhir memakai direktori sementara server; sediakan ruang kosong setidaknya 500 MB per upload MP4 yang dipindai. Untuk beberapa instance backend, gunakan cache bersama agar sesi upload tersedia pada instance yang menerima potongan berikutnya.
- Link pengumpulan tetap didukung untuk URL HTTP/HTTPS umum. Konten di balik link eksternal mengikuti izin layanan tujuan dan tidak dapat dipindai atau dikendalikan SIASAT.

## Referensi resmi

- [Drive API: memilih OAuth scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) — `drive.file` hanya memberi aplikasi akses ke file yang dibuat/dipilih untuk aplikasi.
- [Memulai integrasi Google Workspace](https://developers.google.com/workspace/guides/get-started) — membuat project, mengaktifkan API, menyiapkan OAuth, dan membuat kredensial.
- [Drive API: resumable upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads) — unggahan memakai resumable session.
- [Drive API: mengunduh file](https://developers.google.com/workspace/drive/api/guides/manage-downloads) — backend mengambil konten blob melalui `files.get` dengan `alt=media`.
- [Drive API: mengelola izin](https://developers.google.com/workspace/drive/api/guides/manage-sharing) — SIASAT sengaja tidak menambahkan permission publik; otorisasi diputuskan API SIASAT.
