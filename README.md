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
Berdasarkan skema validasi register, role yang didukung adalah:
- `superadmin`
- `admin`
- `staff`

## Detail Fitur Per Role

Catatan:
- Dokumentasi ini menjelaskan implementasi yang terlihat di sisi frontend saat ini.
- Otorisasi final tetap mengikuti validasi backend/API.

### 1) Superadmin
Fitur utama:
- Akses halaman dashboard dan modul operasional: Dashboard, Order, Product, Customers, Report, Expenses, Settings.
- Melihat seluruh ringkasan keuangan pada halaman laporan.
- Melihat metrik pengeluaran pada statistik laporan.
- Melihat grafik tambahan laporan: grafik order dan grafik pengeluaran.

Detail khusus halaman report:
- Menampilkan `SummaryHeader` (total pendapatan dan laba bersih).
- Menampilkan `ProfitCards` (penjualan/laba kotor dan bersih).
- Menampilkan `expenses` pada `StatsGrid`.
- Menampilkan chart `Grafik Order` dan `Grafik Pengeluaran`.

### 2) Admin
Fitur utama:
- Akses halaman dashboard dan modul operasional: Dashboard, Order, Product, Customers, Report, Expenses, Settings.
- Menggunakan filter laporan dan melihat statistik transaksi umum.
- Melihat grafik customer dan grafik product pada laporan.

Batasan dibanding superadmin (di frontend report):
- Tidak menampilkan ringkasan keuangan tingkat lanjut (`SummaryHeader`, `ProfitCards`).
- Tidak menampilkan metrik `expenses` pada `StatsGrid`.
- Tidak menampilkan chart `Grafik Order` dan `Grafik Pengeluaran`.

### 3) Staff
Fitur utama:
- Akses halaman dashboard dan modul operasional: Dashboard, Order, Product, Customers, Report, Expenses, Settings.
- Menggunakan filter laporan dan melihat statistik transaksi umum.
- Melihat grafik customer dan grafik product pada laporan.

Batasan dibanding superadmin (di frontend report):
- Tidak menampilkan ringkasan keuangan tingkat lanjut (`SummaryHeader`, `ProfitCards`).
- Tidak menampilkan metrik `expenses` pada `StatsGrid`.
- Tidak menampilkan chart `Grafik Order` dan `Grafik Pengeluaran`.

## Ringkasan Matriks Akses (Frontend Saat Ini)

| Modul/Fitur | superadmin | admin | staff |
|---|---|---|---|
| Dashboard | Ya | Ya | Ya |
| Order | Ya | Ya | Ya |
| Product | Ya | Ya | Ya |
| Customers | Ya | Ya | Ya |
| Expenses | Ya | Ya | Ya |
| Settings | Ya | Ya | Ya |
| Report - Filter & statistik transaksi umum | Ya | Ya | Ya |
| Report - Ringkasan keuangan lanjutan | Ya | Tidak | Tidak |
| Report - Metrik expenses pada statistik | Ya | Tidak | Tidak |
| Report - Chart order & pengeluaran | Ya | Tidak | Tidak |
| Report - Chart customer & product | Ya | Ya | Ya |

## Catatan Implementasi
- Halaman `Role Access` saat ini masih placeholder.
- Jika diperlukan pembatasan menu per role di sidebar, perlu penambahan logic role-based rendering pada komponen navigasi.

## Lisensi
license by viery