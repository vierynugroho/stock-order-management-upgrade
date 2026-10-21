# Desain: Multi-Brand, RBAC Dinamis, Migration Runner & Seeder Default

Tanggal: 2026-10-21 · Branch: `feat/fullstack-nextjs` (project Next.js full stack `albana-clodi-upgrade`)

Dokumen ini menurunkan `albana-clodi-backend/plan.md` (rencana multi-brand + role dinamis yang sudah disepakati) ke implementasi di project Next.js ini, ditambah migration runner bergaya sqr-tech dan seeder default. Bagian yang tidak disebut di sini mengikuti `plan.md`.

> **Pembaruan (Task 10b, keputusan user): tiga tingkat role bawaan.**
> - **Superadmin** = level platform (`users.is_platform_admin`), bukan role per brand. Di UI disebut "Superadmin"
>   (sebelumnya "platform admin"); `GET /api/auth/current` mengembalikan `platformRole: "Superadmin" | null`.
> - **Brand Admin** = role bawaan per brand dengan semua permission (menggantikan "Owner"; semua aturan Owner berpindah
>   ke Brand Admin).
> - **Brand User** = role bawaan per brand untuk operasional harian (menggantikan "Staff", set permission sama).
> - Role bawaan lama **"Admin" menjadi role kustom warisan** (nama & permission tetap, `is_default = false`) di brand
>   hasil migrasi; brand baru hanya mendapat Brand Admin + Brand User. Migrasi: `prisma/sql/013_brand_admin_brand_user_roles.sql`.
>
> Penyebutan "Owner"/"Staff"/"Admin bawaan" di bawah yang menggambarkan 006–012 adalah sejarah; nama yang berlaku
> sekarang ditandai di tiap bagian.

## 1. Maksud

- Satu sistem dipakai banyak brand. Data tiap brand terisolasi.
- Role tidak lagi enum tetap (`ADMIN`/`SUPERADMIN`). Brand Admin bisa membuat role sendiri (mis. "Kasir"), memilih permission-nya, dan memberikan role itu ke user.
- Perubahan skema database dijalankan lewat runner SQL yang tercatat dan aman, seperti di sqr-tech, bukan `prisma migrate`.
- `npm run db:seed` tetap menghasilkan data default seperti sekarang, versi multi-brand.

## 2. Tujuan, Non-tujuan, Anti-tujuan

**Tujuan**
1. Migration runner `npm run db:migrate` untuk PostgreSQL.
2. Multi-brand fungsional: login → pilih/aktifkan brand → semua data otomatis ter-scope ke brand aktif.
3. Guard per permission (`product.create`, dst) di semua endpoint, menggantikan `roles: ADMIN_ROLES`.
4. API & UI manajemen role, permission, dan anggota brand (halaman `/role-access`).
5. Level platform (`isPlatformAdmin`, disebut **Superadmin**): membuat brand baru dan menambahkan Brand Admin pertamanya.
6. Seeder default idempotent.

**Non-tujuan**: billing/kuota per brand, audit log perubahan role, berbagi data antar brand, mengaktifkan kembali upload S3, menghapus kolom `users.role` (ditunda ke fase pembersihan).

**Anti-tujuan** (gagal walau secara teknis jalan):
- Data brand A terlihat atau bisa diubah dari brand B, termasuk lewat export Excel, laporan, receipt, dan referensi id di body request.
- User yang sudah ada kehilangan akses setelah migrasi. SUPERADMIN lama harus menjadi Brand Admin (dulu Owner) dan ADMIN lama tetap di role "Admin" (kini role kustom warisan) di brand default, dengan tampilan UI yang sama seperti sebelumnya.
- Database produksi rusak atau perlu diulang manual karena runner tidak punya jalur untuk DB lama.

## 3. Keputusan dari user / plan.md

- Langsung multi-brand (bukan bertahap 1 brand dulu).
- Frontend ikut dikerjakan: halaman Role Access dan pengecekan "superadmin" di UI diganti cek permission.
- Dari plan.md: shared DB + kolom `brandId`; brand aktif dibawa di JWT (bukan subdomain/header); role per (user, brand); `Permission` katalog global; `Role` per brand dengan template Owner/Admin/Staff (kini Brand Admin/Brand User, lihat pembaruan di atas); `User.isPlatformAdmin` untuk level platform.

## 4. Migration runner (meniru sqr-tech `scripts/migrate.mts`)

- File: `prisma/sql/NNN_nama.sql`, dijalankan urut nama, dicatat di tabel `sql_migrations` (filename, checksum SHA-256, status `APPLIED`/`BASELINE`, duration_ms, applied_by, applied_at).
- Perintah: `npm run db:migrate` (status → konfirmasi "ya" → jalankan), `-- --yes`, `-- --dry-run`, `npm run db:migrate:status`, `-- --baseline <file>`.
- Aturan sama dengan sqr-tech: file yang sudah berjalan tidak diulang (bila isinya berubah, beri peringatan); file yang seluruhnya di-comment dianggap "DITUNDA"; ada peringatan untuk file yang berjalan tidak berurutan; satu proses migrate pada satu waktu (`pg_advisory_lock`).
- **Beda dari sqr-tech (keputusan saya):**
  - PostgreSQL mendukung DDL transaksional, jadi setiap file dijalankan dalam satu transaksi. Bila gagal, file itu di-rollback penuh dan tidak dicatat.
  - Perintah DROP ditolak secara default, sama seperti sqr-tech. Pengecualiannya: baris DROP yang diberi komentar `-- allow-drop: <alasan>` tepat di atasnya diizinkan. Ini dibutuhkan karena migrasi multi-brand harus menghapus index unik `categories_name_key`.
  - Koneksi memakai `DATABASE_POOL_URL` (sama dengan app) lewat paket `pg`.
- Prisma Migrate dipensiunkan. Isi `prisma/migrations/*` (5 migrasi, 20250531 s.d. 20250622) dipindah menjadi `001`–`005`. Tabel `_prisma_migrations` dibiarkan.
- File baru:
  - `006_multi_brand_rbac.sql`: tabel brands/permissions/roles/role_permissions/user_brand_roles, kolom `brand_id` (nullable), index, dan FK, diturunkan dari `prisma migrate diff` antara skema sebelum dan sesudah multi-brand. **Ditulis idempotent** (`IF NOT EXISTS`; FK lewat blok `DO` yang mengecek `pg_constraint`; DROP index `categories_name_key` memakai `IF EXISTS` + `-- allow-drop`). Alasannya: kondisi DB produksi tidak diketahui pasti (bisa jadi pernah `db push`), jadi file ini aman dijalankan di DB yang sudah atau belum punya tabel multi-brand.
  - `007_default_brand_backfill.sql`:
    - membuat brand `albana-clodi` bila belum ada (data diambil dari `shop_settings` bila ada, kalau tidak nama "Albana Clodi"),
    - mengisi `brand_id` yang masih NULL,
    - membuat role default Owner/Admin/Staff untuk brand itu beserta katalog permission (kode yang sama dengan seeder),
    - menautkan user lama: `SUPERADMIN` → Owner, `ADMIN` → Admin,
    - mengisi `is_platform_admin = true` untuk user `SUPERADMIN`.
    - Seeder tetap bisa dijalankan ulang di atasnya (upsert).
  - `008_brand_id_not_null.sql`: `brand_id` menjadi NOT NULL di 8 tabel ber-brand, **dengan DEFAULT = id brand `albana-clodi`** (di-set lewat `EXECUTE format(...)`), karena backend Express lama masih menulis ke DB yang sama selama transisi. Default ini dicabut di file SQL baru setelah Express dimatikan. `schema.prisma` ikut diubah (`brandId String`).
  - `013_brand_admin_brand_user_roles.sql` (Task 10b), idempotent, untuk semua brand:
    - role kustom yang kebetulan bernama `Brand Admin`/`Brand User` diberi akhiran ` (kustom)` agar tidak bentrok unique (brand_id, name),
    - role bawaan `Owner` → `Brand Admin`, `Staff` → `Brand User` (rename di tempat, id tetap, sehingga anggota ikut tanpa dipindah),
    - role bawaan `Admin` → role kustom (`is_default = false`, nama & permission tetap),
    - Brand Admin dipastikan memegang semua permission katalog.
- Jalur DB produksi lama: `npm run db:migrate -- --baseline 005_...sql` menandai 001–005 tanpa eksekusi, lalu 006+ dijalankan normal.
- Selama transisi (Express masih hidup):
  - semua data yang ditulis Express masuk ke brand default,
  - Express tetap membaca `users.role` dan `shop_settings`, jadi kedua kolom/tabel itu tidak dihapus,
  - perubahan profil toko lewat Next (tabel `brands`) tidak terlihat di Express, begitu pula sebaliknya. Ini diterima.
- `npm run db:diff` membantu menulis file SQL berikutnya: `prisma migrate diff` dari DB ke `schema.prisma`, hanya ditampilkan, tidak dijalankan. `schema.prisma` tetap sumber tipe Prisma Client dan harus disinkronkan manual dengan file SQL.

## 5. Brand context & auth

- JWT berisi `{ id, activeBrandId? }`. **Permission tidak disematkan di token (keputusan saya, beda dari plan.md 2.1).** Permission dibaca dari DB setiap request dengan satu query (`user_brand_roles` → `role_permissions`). Akibatnya perubahan role langsung berlaku dan masalah token basi di plan.md Risiko #4 hilang.
- `POST /api/auth/login` mengembalikan `token` dan `brands: [{ id, name, slug, role: { id, name } }]`. Bila user hanya punya satu brand, token langsung membawa `activeBrandId` brand itu. Bila punya lebih dari satu, `activeBrandId` kosong dan frontend menampilkan pemilih brand.
- `POST /api/auth/switch-brand { brandId }`: memvalidasi keanggotaan (platform admin boleh ke brand mana pun), lalu menerbitkan token baru.
- `GET /api/auth/current` mengembalikan profil, `isPlatformAdmin`, `platformRole` (`"Superadmin"` bila platform admin, selain itu `null`), `activeBrand`, `role` (nama role di brand aktif), `permissions: string[]`, dan `brands`.
- Platform admin di brand mana pun diperlakukan memiliki semua permission.
- **Register publik dihapus (keputusan user).** Endpoint `POST /api/auth/register` dan halaman `/register` dihapus. Akun hanya dibuat lewat "tambah anggota" (`/api/members`) atau platform admin.
- User dengan `users.role = NULL` tidak ditautkan ke brand mana pun. Ini tidak mengubah apa pun, karena sebelumnya mereka juga sudah ditolak ("Role tidak tersedia").

## 6. Guard

- `createHandler({ permission: "product.create" })` menggantikan `roles`. Bentuk lain: `{ auth: true }` (cukup login, mis. `auth/current`, `regions/*`) dan `{ platformAdmin: true }`.
- Endpoint dengan `permission` mewajibkan brand aktif. Bila tidak ada, respons 403 "Brand aktif belum dipilih". Bila permission tidak dimiliki, respons 403 "Forbidden - tidak memiliki izin <kode>".
- Pemetaan endpoint → kode permission mengikuti katalog di `prisma/seeders/rolePermissionSeeder.ts`: CRUD → `<resource>.create/read/update/delete`, export/import → `.export/.import`, `orders/[id]/cancel` → `order.cancel`, `reports/*` → `report.<x>.view`, `receipts` → `receipt.view`, `shop` → `shop.manage`, `shipping-cost` → `shipping-cost.calculate`, `auth/me` PATCH → `auth.update-profile`.

## 7. Scoping data per brand

- `AsyncLocalStorage` menyimpan `{ userId, brandId }`, diisi oleh `createHandler`.
- `prismaClient()` mengembalikan client hasil `$extends` yang otomatis:
  - menambahkan `brandId` ke `where` untuk find*/count/aggregate/groupBy/update*/delete*/upsert,
  - mengisi `brandId` di `data` untuk create/createMany/upsert,
  - berlaku untuk 8 model ber-brand: Category, Customer, DeliveryPlace, Expense, Order, PaymentMethod, Product, SalesChannel.
- Model turunan di-scope lewat relasi pada operasi baca/ubah/hapus: ProductVariant (`product.brandId`), ProductPrice (`productVariant.product.brandId`), ProductDiscount (`product`), OrderDetail/ShippingService/Installment (`order`), OrderProduct (`Product`).
- Di luar request (seeder, script) tidak ada context, sehingga extension tidak aktif.
- Yang tidak tertangani extension dan harus diaudit manual: 2 `$queryRaw` di `report/service.ts` (tambahkan filter brand), serta nested `connect`/foreign key by id di body (customerId, paymentMethodId, salesChannelId, deliveryPlaceId, productVariantId, categoryId pada order/product create/update). Validasi bahwa id tersebut milik brand aktif.
- Bug lama `connectOrCreate` kategori di import produk diperbaiki memakai `brandId_name`.
- `/api/shop` membaca dan mengubah baris `Brand` aktif, tidak lagi `ShopSetting`. Field respons tetap sama (`name, description, email, phoneNumber, address, owner, logo, banner`).
  - `POST /api/shop` tetap ada agar frontend lama tidak rusak, tetapi perilakunya sama dengan update (brand pasti sudah ada).
  - Tabel `shop_settings` dibekukan: tidak lagi ditulis oleh Next, dan dihapus di fase pembersihan setelah Express mati.

## 8. API baru

| Endpoint | Guard |
|---|---|
| `GET /api/permissions` (katalog, dikelompokkan per resource) | `role.manage` |
| `GET, POST /api/roles` · `GET, PUT, DELETE /api/roles/[id]` (body `{ name, permissionCodes[] }`) | `role.manage` |
| `GET, POST /api/members` (daftar anggota brand; tambah anggota berdasarkan email: user baru dibuat dengan password, user lama langsung ditautkan) · `PUT, DELETE /api/members/[userId]` (ganti role / keluarkan dari brand) | `user.invite` |
| `GET, POST /api/platform/brands` · `POST /api/platform/brands/[id]/members` (tambah Brand Admin pertama) | Superadmin (platform admin) |

Aturan:
- Role `isDefault` tidak bisa dihapus.
- Role Brand Admin selalu memiliki semua permission dan tidak bisa diedit. Role Brand User tidak bisa dihapus/di-rename, permission-nya boleh diubah. `GET /api/roles` menandai Brand Admin dengan `isBrandAdmin: true` (dulu `isOwner`).
- Role yang masih dipakai anggota tidak bisa dihapus.
- Seorang user tidak bisa mengubah role-nya sendiri atau mengeluarkan dirinya sendiri.
- Tiap brand minimal punya satu Brand Admin ("Brand minimal harus memiliki satu Brand Admin").
- Membuat brand baru otomatis membuat role Brand Admin/Brand User dari template (tidak ada lagi Admin bawaan).
- **Batas pemberian hak (keputusan saya):**
  - user tidak bisa memberikan role yang memuat permission yang tidak ia miliki sendiri,
  - role Brand Admin hanya bisa diberikan atau dicabut oleh Brand Admin atau Superadmin ("Forbidden - hanya Brand Admin atau Superadmin yang dapat memberikan/mencabut role Brand Admin"),
  - pemegang `role.manage` hanya bisa memasukkan ke role kustom permission yang ia miliki sendiri,
  - "tambah anggota" dengan email user yang sudah ada langsung menautkannya tanpa persetujuan user itu, karena sistem ini dioperasikan satu organisasi.

## 9. Frontend

- Hook `usePermissions()` / `can(code)` berbasis `GET /api/auth/current`.
- Semua cek `role === "superadmin"` diganti dengan permission yang default-nya hanya dimiliki Brand Admin (dulu Owner), supaya tampilan Admin (kini role kustom warisan) tetap sama dengan sekarang:
  - angka finansial di dashboard, laporan, dan expense → `report.transactions.view`,
  - grafik order di laporan → `report.orders.view`,
  - aksi kategori di produk → `category.*`.
- Menu di sidebar disembunyikan bila user tidak punya permission `.read` modul tersebut.
- Login dengan lebih dari satu brand → layar pilih brand. Header menampilkan brand switcher.
- `/role-access` memiliki dua tab:
  - **Role**: daftar role, buat/edit dengan matriks permission per resource, hapus.
  - **Anggota**: daftar anggota, ganti role, tambah anggota, keluarkan.
- `/platform/brands` (menu "Superadmin", hanya platform admin): daftar brand, buat brand, tambah Brand Admin.
- Header/Profil/Dashboard menampilkan "Superadmin" bila platform admin (beserta role brand aktif, mis. "Superadmin · Brand Admin"), selain itu nama role di brand aktif.
- Halaman `/register` dan link ke sana dihapus.

## 10. Seeder default (`npm run db:seed`)

Urutan dan isinya sama seperti sekarang:
1. Users: superadmin (`isPlatformAdmin`) + admin1–10.
2. Katalog permission (upsert).
3. Brand `albana-clodi`.
4. Role bawaan Brand Admin (selalu semua kode, hanya menambah) dan Brand User (template hanya saat dibuat); role kustom
   warisan "Admin" dibuat bila belum ada dengan `LEGACY_ADMIN_PERMISSIONS` (bila sudah ada, permission-nya tidak diubah).
5. Penautan user: superadmin → Brand Admin (+ `isPlatformAdmin`), admin → role kustom "Admin".
6. Region.
7. Order dan produk contoh dengan `brandId` brand default.

Semua idempotent. Setelah fase transisi, `users.role` tetap diisi oleh seeder, tetapi tidak lagi dibaca oleh kode aplikasi.

## 11. Verifikasi

- Runner diuji pada DB Postgres lokal kosong: 001–008 → seed → status. Diuji juga dua skenario lain:
  - baseline: DB berisi 001–005 dengan data, lalu 006–008 mengisi `brand_id`, role, dan penautan user dengan benar;
  - idempotent: 006 dijalankan di DB yang sudah punya tabel multi-brand.
- Script integrasi `npm run test:api` (memakai server Next pada DB uji):
  - user Admin ditolak di endpoint `category.create`,
  - role kustom tanpa `order.read` ditolak,
  - brand B tidak bisa membaca, mengubah, atau mengekspor data brand A (termasuk lewat `customerId` milik brand A di body order),
  - switch-brand ke brand yang bukan miliknya ditolak.
- `npm run build` lolos.

## 12. Diserahkan ke builder

Struktur file internal, nama helper, detail desain UI (mengikuti komponen yang sudah ada di `components/`), urutan pengerjaan, pesan error selain yang disebut di atas.
