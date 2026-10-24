# Albana Clodi Upgrade

## Deskripsi Singkat
Aplikasi manajemen operasional untuk kebutuhan penjualan, produk, customer, laporan, pengeluaran, dan pengaturan toko.

## API Reference
Dokumentasi API yang digunakan:
https://documenter.getpostman.com/view/22814931/2sB2j689my

## Arsitektur (Full Stack Next.js)
API yang sebelumnya berada di project Express (`albana-clodi-backend`) sekarang berjalan di project ini sebagai Route Handlers Next.js, dengan path dan format respons yang sama, di bawah prefix `/api`.

- `app/api/**/route.ts` — endpoint (pengganti router + controller Express)
- `server/http/` — auth JWT, validasi zod, parsing JSON/form-data (pengganti middleware Express & multer)
- `server/modules/` — model & service per modul (dipindah dari backend)
- `prisma/` — schema, file migrasi SQL (`prisma/sql/*.sql`, lihat `prisma/sql/README.md`), seeders, dan data region untuk seeder
- `server/rbac/` — katalog permission & role bawaan (`catalog.ts`: Brand Admin, Brand User), resolusi akses per brand
- `scripts/migrate.mts` — runner migrasi SQL (`npm run db:migrate`), mencatat file yang sudah berjalan di tabel `sql_migrations`
- Backlog: `createHandler` masih meneruskan body mentah (bukan hasil parse zod) ke handler — ditunda karena berisiko membuang field yang dipakai service tapi tidak dideklarasikan di schema; sementara itu `scalarOnly` (`server/http/sanitize.ts`) dan pemilihan field eksplisit di service menjadi pengaman.

Setup:
1. Salin `.env.example` ke `.env`, lalu isi variabel database, JWT, dan Raja Ongkir.
2. `npm install` (otomatis menjalankan `prisma generate`)
3. Migrasi database:
   - `npm run db:migrate` — tampilkan status lalu jalankan file `prisma/sql/*.sql` yang belum berjalan (setelah konfirmasi `ya`); `npm run db:migrate -- --yes` untuk non-interaktif (CI).
   - `npm run db:migrate:status` — hanya menampilkan status tiap file.
   - DB produksi lama yang dibuat Prisma Migrate: sekali saja `npm run db:migrate -- --baseline 005_penyesuaian.sql` (menandai 001–005 sebagai sudah berjalan tanpa eksekusi), lalu `npm run db:migrate`.
4. `npm run db:seed` untuk seed data
5. `npm run dev`
6. Test: `TEST_DATABASE_URL=postgresql://<user>@localhost:5432/albana_test npm test` (nama database harus berakhiran `_test`; isinya di-reset oleh test)

## Role Yang Tersedia
Akses diatur per brand (multi-brand RBAC, lihat `docs/superpowers/specs/2026-10-21-multi-brand-rbac-design.md`).
Secara bawaan ada tiga tingkat:

- **Superadmin** — level platform (`users.is_platform_admin = true`), bukan role per brand. Mengelola semua brand
  lewat menu *Superadmin* (`/platform/brands`): membuat brand dan menambahkan Brand Admin pertamanya. Di brand mana
  pun memiliki semua permission brand (boleh beralih ke brand mana saja).
- **Brand Admin** — role bawaan per brand dengan **semua** permission brand (dulu bernama "Owner"). Tidak bisa
  diubah/dihapus/di-rename. Hanya Brand Admin atau Superadmin yang dapat memberikan/mencabut role Brand Admin, dan
  setiap brand minimal memiliki satu Brand Admin.
- **Brand User** — role bawaan per brand untuk operasional harian (dulu bernama "Staff"): lihat produk, kelola
  customer & order, lihat data master pengiriman/pembayaran/channel. Tidak bisa dihapus/di-rename; permission-nya
  boleh diubah oleh Brand Admin di halaman *Role Access*.

Selain itu Brand Admin dapat membuat **role kustom** berisi permission apa pun yang ia miliki.

Catatan migrasi: di brand hasil migrasi (data lama), role **"Admin"** yang dulu bawaan kini menjadi **role kustom
warisan** (`prisma/sql/013_brand_admin_brand_user_roles.sql`): nama & permission-nya tetap sehingga user `ADMIN`
lama tidak berubah aksesnya, tetapi role itu bisa diubah/dihapus seperti role kustom lain. Brand baru hanya mendapat
Brand Admin + Brand User. Seeder menautkan user `SUPERADMIN` ke Brand Admin (dan menjadikannya Superadmin) serta user
`ADMIN` (admin1–10) ke role kustom "Admin".

## Ringkasan Matriks Akses (Frontend, Role Bawaan)

Menu/halaman ditampilkan berdasarkan permission brand aktif (`lib/permissions.ts`); API tetap menegakkan semua aturan.

| Modul/Fitur | Brand Admin | Brand User | Admin (kustom warisan) |
|---|---|---|---|
| Dashboard | Ya | Ya | Ya |
| Order (lihat, buat, ubah) | Ya | Ya | Ya |
| Product (lihat) | Ya | Ya | Ya |
| Product (tambah/ubah/hapus, import/export) | Ya | Tidak | Ya |
| Stok varian yang sudah ada: tambah (`product.stock-increase`) | Ya | Tidak | Ya |
| Stok varian yang sudah ada: kurangi (`product.stock-decrease`) | Ya | Tidak | Tidak |
| Kelola kategori | Ya | Tidak | Tidak |
| Customers | Ya | Ya | Ya |
| Expenses | Ya | Tidak | Ya |
| Report | Ya | Tidak | Ya |
| Report - Ringkasan keuangan & chart order/pengeluaran (`report.transactions.view`) | Ya | Tidak | Tidak |
| Settings - profil toko (`shop.manage`) | Ya | Tidak | Tidak |
| Settings - rekening, asal pengiriman, channel (lihat) | Ya | Ya | Ya |
| Role Access (role & anggota) | Ya | Tidak | Tidak |
| Superadmin - kelola brand | Hanya Superadmin | Hanya Superadmin | Hanya Superadmin |

## Catatan Implementasi
- Label role di Header/Profil/Dashboard: "Superadmin" bila platform admin (diikuti role di brand aktif, mis.
  "Superadmin · Brand Admin"), selain itu nama role di brand aktif. `GET /api/auth/current` mengembalikan
  `platformRole: "Superadmin" | null` di samping `role` (nama role di brand aktif).

- Stok: pada update produk, menaikkan stok varian yang sudah ada butuh `product.stock-increase`, menurunkannya butuh
  `product.stock-decrease` (403 bila tidak punya). Varian baru dan produk baru bebas menentukan stok awal. Import Excel
  produk hanya membuat produk baru, jadi tidak terkena aturan ini.
- Sumber kebenaran role: `user_brand_roles.role_id` per brand + `users.is_platform_admin`. Aplikasi Next tidak menulis
  `users.role` (enum lama milik Express); nilai enum `BRAND_ADMIN`/`BRAND_USER` (`prisma/sql/015`) ada di schema tetapi
  tidak dipakai.

### Mode Global (Superadmin) & branding
- Superadmin selalu login di **mode Global** (token tanpa brand). `POST /api/auth/switch-brand` dengan
  `{ "brandId": "<uuid>" }` masuk ke brand, `{ "brandId": null }` kembali ke Global (hanya platform admin).
- `GET /api/auth/current` mengembalikan `mode: "global" | "brand"` dan `branding` efektif
  (`appName`, `logo`, `primaryLight`, `secondaryLight`, `primaryDark`, `secondaryDark`): logo & warna brand aktif bila
  diisi, per field fallback ke pengaturan global.
- Pengaturan global (tabel singleton `app_settings`): `GET /api/app-settings/public` (tanpa login, untuk halaman
  login) dan `GET/PATCH /api/app-settings` (platform admin). Branding per brand diubah lewat `PATCH /api/shop`.

### Storage file (logo)
- `server/lib/storage.ts`: `putObject({ key, body, contentType }) → URL publik` dan `deleteObject(url)`. DB hanya
  menyimpan URL. Driver dari env `STORAGE_DRIVER`:
  - `local` (default): file di `storage/uploads/<key>` (di-gitignore, sengaja di luar `public/`), URL `/uploads/<key>`
    hanya disajikan oleh `app/uploads/[...key]/route.ts` dengan header `nosniff` + CSP sandbox.
    Butuh disk persisten — tidak cocok untuk serverless/container tanpa volume.
  - `s3`: bucket S3-compatible lewat `S3_ENDPOINT`, `S3_REGION` (default `auto`), `S3_BUCKET`, `S3_ACCESS_KEY_ID`,
    `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL` (opsional). Rekomendasi termurah: **Cloudflare R2** (tanpa biaya egress);
    lihat `.env.example`.
    - `S3_PUBLIC_URL` kosong → URL `/uploads/<key>`; aplikasi membaca file dari bucket (bucket boleh privat) dan
      menyajikannya dengan header aman + cache 1 tahun. Dipakai bila belum ada custom domain, karena `*.r2.dev`
      diblokir sebagian ISP di Indonesia.
    - `S3_PUBLIC_URL` diisi custom domain R2 (mis. `https://assets.domainanda.com`) → logo langsung lewat CDN
      Cloudflare. Logo lama ber-URL `/uploads/...` tetap tersaji lewat aplikasi.
  - Folder: logo brand di `brands/<slug>-<6 karakter id brand>/logo-<waktu>.<ext>`, logo aplikasi di
    `app/logo-<waktu>.<ext>`; route `/uploads` hanya menyajikan kedua folder itu.
- `POST /api/uploads/logo` (multipart field `file`, PNG/JPEG/WEBP — SVG tidak didukung, maks 2 MB; body tanpa
  `Content-Length` atau melebihi batas → 413 sebelum dibaca) → `{ url }`. Di brand aktif butuh
  `shop.manage` (logo brand); platform admin di mode Global mengunggah logo aplikasi.

## Lisensi
license by viery