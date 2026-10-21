# Multi-Brand, RBAC Dinamis, Migration Runner & Seeder — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Albana Clodi (Next.js full stack) menjadi multi-brand dengan role & permission dinamis per brand, skema dikelola runner SQL bergaya sqr-tech, dan seeder default idempotent.

**Architecture:** Runner `scripts/migrate.mts` menjalankan `prisma/sql/*.sql` ke PostgreSQL dan mencatatnya di `sql_migrations`. Brand aktif dibawa JWT; permission dibaca dari DB per request oleh `createHandler`. Scoping data memakai `AsyncLocalStorage` + Prisma `$extends` yang menyisipkan `brandId` otomatis.

**Tech Stack:** Next.js 16 route handlers, Prisma 6 (PostgreSQL), `pg`, `jsonwebtoken`, zod v3 (`zod/v3`) di server, React Query di frontend, `node:test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-10-21-multi-brand-rbac-design.md` (turunan dari `../albana-clodi-backend/plan.md`). Baca keduanya sebelum mengerjakan task.

## Global Constraints

- Branch kerja: `feat/fullstack-nextjs`. Commit per task, pesan berbahasa Inggris konvensional (`feat:`, `test:`, `fix:`), diakhiri `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Format respons API tetap `ServiceResponse` (`{ success, message, responseObject, statusCode }`); path API lama tidak berubah.
- Koneksi DB: `DATABASE_POOL_URL` (app & runner). Test memakai `TEST_DATABASE_URL`, default `postgresql://localhost:5432/albana_test` (Postgres lokal sudah jalan di `/tmp:5432`). Test tidak pernah menyentuh DB selain DB test.
- Brand default: slug `albana-clodi`, nama dari `shop_settings.name` atau `"Albana Clodi"`.
- Role template: `Owner` (semua permission), `Admin` (semua kecuali `category.create/read/update/delete`, `role.manage`, `shop.manage`, `user.invite`, `report.orders.view`, `report.transactions.view`), `Staff` (daftar `staffPermissionCodes` di `prisma/seeders/rolePermissionSeeder.ts` saat ini). Katalog permission = array `permissions` di file yang sama, ditambah tidak ada kode baru.
- 8 model ber-brand: `Category, Customer, DeliveryPlace, Expense, Order, PaymentMethod, Product, SalesChannel`.
- Pesan error baku: `"Brand aktif belum dipilih"` (403), `"Forbidden - tidak memiliki izin <kode>"` (403), `"Forbidden - hanya platform admin"` (403), `"Data tidak ditemukan di brand aktif"` (404, untuk referensi id lintas brand).
- Kode server mengikuti gaya file sekitar (tab, double quote) dan komentar berbahasa Indonesia secukupnya.
- Express lama masih menulis ke DB yang sama: jangan hapus `users.role`, `shop_settings`, atau kolom lama apa pun.

## Review Focus

1. **Referensi id lintas brand di body** (mis. `ordererCustomerId` milik brand B saat membuat order di brand A) harus ditolak 404 — diuji di Task 6.
2. **Export Excel & laporan** (`$queryRaw` di `report/service.ts`) hanya berisi data brand aktif — diuji di Task 6.
3. **Token lama tanpa `activeBrandId`** (dari sebelum deploy) tetap bisa login ulang; endpoint ber-permission membalas 403 "Brand aktif belum dipilih", bukan 500 — diuji di Task 5.
4. **User yang dikeluarkan dari brand / role-nya diganti** kehilangan akses pada request berikutnya, tanpa logout — diuji di Task 7.
5. **Runner dijalankan dua kali / berbarengan / file diubah setelah berjalan** tidak menjalankan ulang dan tidak merusak data — diuji di Task 1 dan 2.

---

## File Structure

| Path | Tanggung jawab |
|---|---|
| `scripts/lib/sql-guard.mts` | parsing SQL: `splitStatements`, `findDrops` (hormati `-- allow-drop:`), `hasStatements`, `checksum`, `describeTarget` |
| `scripts/lib/migrator.mts` | logika runner yang bisa dipanggil test: `readMigrationFiles`, `migrationStatus`, `applyPending`, `baseline` |
| `scripts/migrate.mts` | CLI (flag, konfirmasi "ya", output status) di atas `migrator.mts` |
| `prisma/sql/001…008_*.sql` | skema resmi |
| `server/rbac/catalog.ts` | katalog permission & template role (satu sumber untuk seeder, service, test) |
| `server/rbac/access.ts` | resolusi role + permission user di suatu brand |
| `server/rbac/defaultRoles.ts` | membuat role template untuk brand baru |
| `server/http/context.ts` | `AsyncLocalStorage` konteks request |
| `server/config/prisma.ts` | client dasar + client ber-scope brand |
| `server/http/brandRefs.ts` | validasi id referensi di body milik brand aktif |
| `server/modules/{role,member,platform}/` | service API baru |
| `tests/helpers/*.ts`, `tests/**/*.test.ts` | harness test |
| `lib/permissions.ts`, `hooks/usePermissions.ts` | permission di frontend |
| `app/(dashboard)/role-access/`, `app/(dashboard)/platform/brands/`, `app/(auth)/select-brand/` | UI baru |

---

### Task 1: Harness test + migration runner + SQL 001–005

**Files:**
- Create: `scripts/lib/sql-guard.mts`, `scripts/lib/migrator.mts`, `scripts/migrate.mts`, `prisma/sql/001_new_init.sql` … `005_penyesuaian.sql` (salin apa adanya dari `prisma/migrations/<timestamp>_<nama>/migration.sql`, urutan sama), `tests/helpers/db.ts`, `tests/migrate/sql-guard.test.ts`, `tests/migrate/migrator.test.ts`
- Modify: `package.json` (deps `pg`, `@types/pg`; scripts di bawah), `.env.example` (tambah `TEST_DATABASE_URL`)
- Delete: `prisma/migrations/` (setelah disalin), script `db:migrate`/`db:deploy` lama

**Interfaces:**
- Produces:
  - `splitStatements(sql: string): { sql: string; line: number }[]` — memecah per `;` di luar komentar, string, identifier ber-kutip, dan blok dollar-quoted (`$$ … $$`, `$tag$ … $tag$`).
  - `findDrops(sql: string): { line: number; text: string }[]` — semua `DROP` di luar komentar/string, kecuali statement yang baris tepat di atasnya `-- allow-drop: <alasan>`.
  - `hasStatements(sql: string): boolean`, `checksum(sql: string): string` (SHA-256 hex), `describeTarget(url: string): string` (host/db tanpa password).
  - `migrator.mts`: `type MigrationFile = { name; sql; checksum; active: boolean; applied?: AppliedRow }`; `readMigrationFiles(dir = "prisma/sql"): MigrationFile[]` (urut `localeCompare(..., "en", { numeric: true })`); `migrationStatus(client: pg.Client, dir?): Promise<MigrationFile[]>`; `applyPending(client, opts: { dir?: string; appliedBy: string }): Promise<string[]>` (nama file yang dijalankan; lempar `Error` bila ada DROP tanpa izin, sebelum eksekusi apa pun); `baseline(client, upTo: string, appliedBy: string): Promise<string[]>`.
  - Tabel `sql_migrations(id serial pk, filename varchar(255) unique, checksum char(64), status varchar(20) check in ('APPLIED','BASELINE'), duration_ms int null, applied_by varchar(100), applied_at timestamptz default now())`.
  - Tiap file dijalankan dalam `BEGIN … COMMIT` bersama `INSERT` ke `sql_migrations`; gagal → `ROLLBACK`, berhenti. Lock: `pg_try_advisory_lock(hashtext('albana_sql_migrations'))`, gagal → `Error("Proses db:migrate lain sedang berjalan")`.
  - Script npm: `db:migrate` = `tsx scripts/migrate.mts`, `db:migrate:status` = `tsx scripts/migrate.mts --status`, `db:diff` = `prisma migrate diff --from-url "$DATABASE_POOL_URL" --to-schema-datamodel prisma/schema.prisma --script`, `test` = `node --import tsx --test "tests/**/*.test.ts"`. CLI flag: `--status`, `--yes`, `--dry-run`, `--baseline <file>`; konfirmasi interaktif harus diketik `ya`. Output CLI meniru `sqr-tech/scripts/migrate.mts` (label SUDAH/BASELINE/BELUM/DITUNDA, peringatan checksum berubah, file tercatat tapi hilang, tidak berurutan).
  - `tests/helpers/db.ts`: `TEST_DB_URL: string`; `resetDatabase(): Promise<void>` (`DROP SCHEMA public CASCADE; CREATE SCHEMA public;` — hanya bila nama DB berakhiran `_test`, selain itu lempar); `withClient<T>(fn: (c: pg.Client) => Promise<T>): Promise<T>`; `migrateTestDb(): Promise<void>` (reset + `applyPending`). Helper membuat DB `albana_test` bila belum ada.

- [ ] **Step 0: Commit pekerjaan migrasi Express → Next.js yang belum di-commit** (semua perubahan saat ini di branch, termasuk dokumen spec & plan) — `feat: migrate Express API into Next.js route handlers`. Pastikan `.env` tidak ikut.
- [ ] **Step 1: Tulis test `sql-guard.test.ts`** — kasus: `splitStatements` tidak memecah `;` di dalam `'a;b'`, `-- x;`, `/* ; */`, `DO $$ BEGIN ...; END $$;` (hasil 1 statement), nomor baris benar; `findDrops("DROP INDEX x;")` panjang 1; `findDrops("-- allow-drop: unik per brand\nDROP INDEX IF EXISTS x;")` panjang 0; `findDrops("ALTER TABLE t DROP COLUMN c;")` panjang 1; `findDrops("SELECT 'drop table';")` panjang 0; `hasStatements("-- semua\n-- di-comment")` false.
- [ ] **Step 2: Tulis test `migrator.test.ts`** pada direktori fixture sementara (`fs.mkdtempSync`) berisi `001_a.sql` (CREATE TABLE a) dan `002_b.sql` (CREATE TABLE b): `applyPending` mengembalikan `["001_a.sql","002_b.sql"]`; panggilan kedua mengembalikan `[]`; mengubah isi `001_a.sql` → `migrationStatus` memberi `applied.checksum !== checksum` dan `applyPending` tetap `[]`; file `003_bad.sql` berisi `CREATE TABLE c(); SELECT 1/0;` → lempar, tabel `c` tidak ada, `003` tidak tercatat; file `004_drop.sql` berisi `DROP TABLE a;` → lempar sebelum eksekusi apa pun; `baseline(client, "002_b.sql", "test")` pada DB kosong mencatat 2 baris status `BASELINE` tanpa membuat tabel; dua `applyPending` paralel → salah satu lempar error lock.
- [ ] **Step 3: Jalankan `npm test`** — Expected: FAIL (modul belum ada).
- [ ] **Step 4: Implementasi `sql-guard.mts`, `migrator.mts`, `migrate.mts`, salin SQL 001–005, update `package.json`, hapus `prisma/migrations/`.**
- [ ] **Step 5: Jalankan `npm test`** — Expected: semua PASS. Lalu `TEST: DATABASE_POOL_URL=$TEST_DATABASE_URL npm run db:migrate -- --yes` di DB test yang di-reset → 5 file `✓`, lalu `npm run db:migrate:status` → `Sudah: 5 · Belum: 0`.
- [ ] **Step 6: Commit** — `feat: add SQL migration runner for PostgreSQL`

---

### Task 2: SQL 006–008 + `schema.prisma`

**Files:**
- Create: `prisma/sql/006_multi_brand_rbac.sql`, `007_default_brand_backfill.sql`, `008_brand_id_not_null.sql`, `server/rbac/catalog.ts`, `tests/migrate/multi-brand.test.ts`
- Modify: `prisma/schema.prisma` (`brandId String` + relasi `Brand` wajib di 8 model), `prisma/seeders/rolePermissionSeeder.ts` (impor katalog dari `server/rbac/catalog.ts`, jangan duplikasi)

**Interfaces:**
- Produces:
  - `server/rbac/catalog.ts`: `PERMISSIONS: readonly { code: string; resource: string; action: string; description: string }[]` (isi = array `permissions` seeder sekarang); `type PermissionCode = (typeof PERMISSIONS)[number]["code"]`; `DEFAULT_ROLES: { name: "Owner" | "Admin" | "Staff"; permissions: "ALL" | PermissionCode[] }[]` sesuai Global Constraints; `OWNER_ROLE_NAME = "Owner"`.
  - Skema DB sesudah 008 = hasil `prisma/schema.prisma` yang baru (dibuktikan oleh test `db:diff` kosong).
- 006: diturunkan dari `npx prisma migrate diff --from-schema-datamodel <schema sebelum multi-brand> --to-schema-datamodel prisma/schema.prisma --script` (skema sebelum = `git -C ../albana-clodi-backend show ac383ea~1:prisma/schema.prisma`), lalu dibuat idempotent: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE [UNIQUE] INDEX IF NOT EXISTS`, FK dibungkus `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '<nama>') THEN ALTER TABLE … ADD CONSTRAINT …; END IF; END $$;`, dan `-- allow-drop: Category kini unik per (brand_id, name)` di atas `DROP INDEX IF EXISTS "categories_name_key";`.
- 007: (semua idempotent, `ON CONFLICT DO NOTHING/UPDATE`) insert brand `albana-clodi` dari `shop_settings` terbaru bila belum ada; `UPDATE <8 tabel> SET brand_id = <id brand> WHERE brand_id IS NULL`; insert katalog permission (kode sama persis dengan `PERMISSIONS`); insert role Owner/Admin/Staff (`is_default = true`) + `role_permissions` sesuai `DEFAULT_ROLES`; `user_brand_roles` untuk `users.role='SUPERADMIN'` → Owner, `'ADMIN'` → Admin (tidak menimpa yang sudah ada); `UPDATE users SET is_platform_admin = true WHERE role = 'SUPERADMIN'`.
- 008: blok `DO` yang membaca id brand `albana-clodi` lalu per tabel `EXECUTE format('ALTER TABLE %I ALTER COLUMN brand_id SET DEFAULT %L', t, id)` dan `ALTER COLUMN brand_id SET NOT NULL`. Komentar file menjelaskan default dicabut setelah Express dimatikan.

- [ ] **Step 1: Tulis `multi-brand.test.ts`**:
  - *fresh*: `migrateTestDb()` → `npx prisma migrate diff --from-url $TEST_DB_URL --to-schema-datamodel prisma/schema.prisma --exit-code` keluar 0 (tanpa diff).
  - *baseline + data lama*: reset, jalankan hanya 001–005, insert `shop_settings(name='Toko X')`, 1 user `SUPERADMIN`, 1 user `ADMIN`, 1 user role NULL, 1 category, 1 customer, 1 order; lalu `applyPending` → brand `albana-clodi` bernama `Toko X`; semua baris punya `brand_id` brand itu; SUPERADMIN tertaut Owner & `is_platform_admin = true`; ADMIN tertaut Admin; user NULL tanpa tautan; Owner punya `PERMISSIONS.length` permission; Admin tidak punya `role.manage`; insert `INSERT INTO customers (id, name) VALUES (...)` tanpa brand_id berhasil dan memakai brand default.
  - *idempotent*: pada DB hasil kasus fresh, jalankan isi `006`, `007`, `008` sekali lagi langsung via `client.query` → tanpa error dan jumlah baris `roles`/`permissions` tidak berubah.
  - *katalog*: kode permission di DB setelah 007 sama dengan `PERMISSIONS.map(p => p.code)` (urutan diabaikan).
- [ ] **Step 2: Jalankan `npm test -- tests/migrate/multi-brand.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Tulis `catalog.ts`, SQL 006–008, ubah `schema.prisma`, `npx prisma generate`.**
- [ ] **Step 4: Jalankan `npm test` dan `npx tsc --noEmit`** — Expected: test PASS. Error tipe di service akibat `brandId` wajib dibiarkan sampai Task 4 (catat jumlahnya), kecuali bila memblokir test.
- [ ] **Step 5: Commit** — `feat: add multi-brand RBAC schema migrations with default brand backfill`

---

### Task 3: Seeder default multi-brand

**Files:**
- Modify: `prisma/seeders/main.ts`, `userSeeder.ts`, `rolePermissionSeeder.ts`, `productSeeder.ts`, `orderSeeder.ts`
- Create: `server/rbac/defaultRoles.ts`, `tests/seed/seed.test.ts`

**Interfaces:**
- Consumes: `PERMISSIONS`, `DEFAULT_ROLES` (Task 2).
- Produces: `ensureDefaultRoles(db: Prisma.TransactionClient | PrismaClient, brandId: string): Promise<Record<"Owner" | "Admin" | "Staff", { id: string }>>` — upsert role + sinkronkan permission; dipakai seeder dan Task 8. `main.ts` mengekspor `runSeed(): Promise<void>` (dan tetap menjalankan bila dipanggil langsung) serta melempar error (tidak menelan) sehingga exit code ≠ 0 saat gagal.
- Urutan `runSeed`: users (sama seperti sekarang; superadmin `isPlatformAdmin: true`) → katalog permission → brand `albana-clodi` → `ensureDefaultRoles` → tautan user (superadmin→Owner, admin1–10→Admin) → region → order & produk contoh dengan `brandId` brand default.

- [ ] **Step 1: Tulis `seed.test.ts`** — pada DB hasil `migrateTestDb()`: `runSeed()` dua kali berturut-turut tanpa error; setelahnya 1 brand, 11 user, `superadmin@albana.com` tertaut Owner & `isPlatformAdmin`, `admin3@albana.com` tertaut Admin, jumlah `roles` = 3, tidak ada `products`/`orders` dengan `brand_id` selain brand default.
- [ ] **Step 2: Jalankan test** — Expected: FAIL.
- [ ] **Step 3: Implementasi.** Data region dibaca dari `prisma/data/*.json` (sudah ada).
- [ ] **Step 4: Jalankan test** — Expected: PASS. Juga `DATABASE_POOL_URL=$TEST_DATABASE_URL npm run db:seed` exit 0.
- [ ] **Step 5: Commit** — `feat: make default seeder multi-brand aware`

---

### Task 4: Konteks request + Prisma brand scoping

**Files:**
- Create: `server/http/context.ts`, `tests/helpers/context.ts`, `tests/scoping/prisma-scope.test.ts`
- Modify: `server/config/prisma.ts`, service yang gagal type-check karena `brandId` wajib (isi `brandId` lewat extension, bukan manual — cukup ubah tipe input bila perlu), `server/modules/product/productService.ts` (import Excel: `connectOrCreate.where = { brandId_name: { brandId, name } }`, hapus `@ts-expect-error`)

**Interfaces:**
- Produces:
  - `context.ts`: `type RequestContext = { userId: string; brandId: string | null }`; `runWithContext<T>(ctx: RequestContext, fn: () => Promise<T>): Promise<T>`; `currentBrandId(): string | null`.
  - `prisma.ts`: `basePrisma(): PrismaClient` (tanpa scope, untuk auth/seeder/platform); `prismaClient()` mengembalikan client `$extends` yang, **hanya bila `currentBrandId()` tidak null**:
    - 8 model ber-brand: `where.brandId = brandId` untuk `findUnique(OrThrow)/findFirst(OrThrow)/findMany/count/aggregate/groupBy/update/updateMany/delete/deleteMany/upsert`; `data.brandId = brandId` untuk `create`, tiap elemen `createMany`, dan `upsert.create`.
    - Model turunan, hanya `where` pada operasi baca/ubah/hapus: `ProductVariant` → `product: { brandId }`, `ProductPrice` → `productVariant: { product: { brandId } }`, `ProductDiscount` → `product: { brandId }`, `OrderDetail`/`ShippingService`/`Installment` → `order: { brandId }`, `OrderProduct` → `Product: { brandId }`.
  - Tipe kembalian `prismaClient()` tetap kompatibel dengan pemakaian `$transaction(async (tx) => …)` yang sudah ada.
  - `tests/helpers/context.ts`: `asBrand<T>(brandId: string, fn: () => Promise<T>)`.

- [ ] **Step 1: Tulis `prisma-scope.test.ts`** (DB seeded + brand kedua `brand-b` dibuat via `basePrisma`): di `asBrand(B)`, `customer.create({ data: { name: "x" } })` menghasilkan `brandId === B`; `customer.findMany()` tidak memuat customer brand default; `customer.findUnique({ where: { id: <id customer brand default> } })` → `null`; `customer.update` dengan id brand default → lempar `P2025`; `customer.count()` = jumlah brand B saja; `productVariant.findUnique` id varian brand default → `null`; di luar konteks `customer.findMany()` mengembalikan semua brand.
- [ ] **Step 2: Jalankan test** — Expected: FAIL.
- [ ] **Step 3: Implementasi** `context.ts`, extension di `prisma.ts`, perbaikan kategori di import produk.
- [ ] **Step 4: Jalankan `npm test` dan `npx tsc --noEmit`** — Expected: PASS, tsc 0 error.
- [ ] **Step 5: Commit** — `feat: scope Prisma queries to the active brand`

---

### Task 5: Auth brand-aware + guard permission

**Files:**
- Create: `server/rbac/access.ts`, `app/api/auth/switch-brand/route.ts`, `tests/helpers/http.ts`, `tests/auth/auth.test.ts`
- Modify: `server/http/auth.ts`, `server/http/handler.ts`, `server/modules/auth/{model,service}.ts`, `app/api/auth/{login,current,me}/route.ts`
- Delete: `app/api/auth/register/route.ts`, `RegisterSchema` & `authService.register`, `server/http/roles.ts` (setelah Task 6 tidak dipakai; hapus di Task 6)

**Interfaces:**
- Consumes: `runWithContext` (Task 4), `PermissionCode` (Task 2).
- Produces:
  - `access.ts`: `type BrandAccess = { brand: { id; name; slug }; role: { id; name } | null; permissions: PermissionCode[] }`; `resolveAccess(user: { id: string; isPlatformAdmin: boolean }, brandId: string): Promise<BrandAccess | null>` (null = bukan anggota & bukan platform admin; platform admin → semua kode, `role` = role anggota bila ada); `listBrands(user): Promise<{ id; name; slug; role: { id; name } | null }[]>` (platform admin → semua brand aktif).
  - `auth.ts`: `signToken(payload: { id: string; activeBrandId: string | null }): string` (expiry sama dengan sekarang di `auth/service.ts`); `authenticate(req)` → `AuthUser = { id; email; fullname; isPlatformAdmin: boolean; activeBrandId: string | null }`. `authorizeRoles` dihapus.
  - `createHandler` options: `{ auth?: true; permission?: PermissionCode; platformAdmin?: true; schema?; nestedBody?; guards? }` (`roles` dihapus). Context handler ditambah `brandId: string | null` dan `access: BrandAccess | null`. Urutan: authenticate → (permission) cek `activeBrandId` (403 "Brand aktif belum dipilih") → `resolveAccess` (null → 403 "Brand aktif belum dipilih") → cek kode (403 "Forbidden - tidak memiliki izin <kode>") → (platformAdmin) cek flag → body/guards/schema/handler, semuanya dijalankan di dalam `runWithContext({ userId, brandId })`.
  - Login `POST /api/auth/login` → `responseObject: { token, brands }`; satu brand → token ber-`activeBrandId`. `POST /api/auth/switch-brand` body `{ brandId: uuid }`, `{ auth: true }` → `{ token }` atau 403 `"Forbidden - bukan anggota brand ini"`. `GET /api/auth/current` (`{ auth: true }`) → `{ id, email, fullname, phoneNumber, isPlatformAdmin, role: string | null, permissions, activeBrand: {id,name,slug} | null, brands }`. `PATCH /api/auth/me` → `{ auth: true }` + cek `auth.update-profile` hanya bila ada brand aktif.
  - `tests/helpers/http.ts`: `call(handler, opts: { method?; url?: string; token?: string; json?: unknown; form?: FormData; params?: Record<string,string> }): Promise<{ status: number; body: any }>` (membangun `NextRequest`, `params` via `Promise.resolve`); `loginAs(email: string, password: string): Promise<string>`; `tokenFor(userId: string, activeBrandId: string | null): string`.

- [ ] **Step 1: Tulis `auth.test.ts`** (DB seeded): login `admin1@albana.com` → status 200, `brands.length === 1`, token mengandung `activeBrandId`; `current` dengan token itu → `role === "Admin"`, `permissions` tidak memuat `role.manage`; `POST /api/categories` dengan token admin → 403 `"Forbidden - tidak memiliki izin category.create"`; `tokenFor(admin, null)` ke `GET /api/orders` → 403 `"Brand aktif belum dipilih"`; token format lama `{ id }` saja ke `GET /api/orders` → 403 (bukan 500); switch-brand admin ke brand B (bukan anggota) → 403; superadmin (platform admin) switch ke brand B → 200 dan `current.permissions.length === PERMISSIONS.length`; `POST /api/auth/register` → 404.
- [ ] **Step 2: Jalankan test** — Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan `npm test`** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: brand-aware auth with permission guard`

---

### Task 6: Pasang permission di semua route + isolasi lintas brand

**Files:**
- Modify: semua `app/api/**/route.ts` yang memakai `roles`, `server/modules/report/service.ts` (2 `$queryRaw`), `server/modules/order/service.ts`, `server/modules/product/productService.ts`, `server/modules/shop/service.ts`, `app/api/shop/route.ts`, `server/http/validateStock.ts` (lihat Interfaces)
- Create: `server/http/brandRefs.ts`, `tests/scoping/cross-brand.test.ts`
- Delete: `server/http/roles.ts`

**Pemetaan guard** (`permission` kecuali disebut lain):

| Route | Guard |
|---|---|
| `regions/*`, `auth/current`, `auth/switch-brand` | `auth: true` |
| `<modul>` GET list / `[id]` GET | `<res>.read` |
| POST / PUT / DELETE | `<res>.create` / `.update` / `.delete` |
| `*/export/excel`, `*/import/excel` | `<res>.export`, `<res>.import` |
| `orders/[id]/cancel` | `order.cancel` |
| `reports/<x>` | `report.<x>.view` |
| `receipts/[orderId]` | `receipt.view` |
| `shop` (GET/POST/PATCH) | `shop.manage` |
| `shipping-cost/calculate` | `shipping-cost.calculate` |
| `health-check` | tanpa guard |

`<res>`: `product, category, customer, order, expense, delivery-place, payment-method, sales-channel`.

**Interfaces:**
- Produces: `assertBrandRefs(refs: Partial<Record<"customer" | "paymentMethod" | "salesChannel" | "deliveryPlace" | "category" | "product" | "productVariant", (string | null | undefined)[]>>): Promise<ServiceResponse<null> | null>` — memakai `prismaClient()` (sudah ber-scope), menghitung id unik non-kosong per model; bila ada yang tidak ditemukan → `ServiceResponse.failure("Data tidak ditemukan di brand aktif", null, 404)`. Dipanggil sebagai `guards` di route order (POST/PUT: `ordererCustomerId`, `deliveryTargetCustomerId`, `deliveryPlaceId`, `salesChannelId`, payment method id di body, semua `productVariantId`/`productId` item) dan product (PUT: `productVariants[].id`; `categoryId` bila ada). Implementer membaca `server/modules/order/model.ts` dan `product/productModel.ts` untuk path field yang tepat.
- `$queryRaw` laporan: tambahkan `AND o.brand_id = ${currentBrandId()}::uuid` (atau setara pada tabel utama query).
- `validateStock`: semantik lama "role ADMIN tidak boleh menaikkan stok" diganti "user tanpa permission `shop.manage` tidak boleh menaikkan stok" (Owner punya, Admin tidak — perilaku default sama dengan sebelumnya). Fungsi menerima `access: BrandAccess`.
- Shop service: baca/ubah `brand` aktif (`basePrisma().brand` dengan `where: { id: brandId }`); `createShopSetting` berperilaku sama dengan update; bentuk respons tetap `{ shopSetting: { name, description, email, phoneNumber, address, owner, logo, banner, … } }` seperti sekarang.

- [ ] **Step 1: Tulis `cross-brand.test.ts`** (seeded + brand B dengan Owner `owner-b@test.local` dan 1 customer, 1 payment method, 1 order milik B): dengan token Owner brand default — `GET /api/customers` tidak memuat customer B; `GET /api/customers/<idB>` → 404 atau `success:false`; `PUT /api/customers/<idB>` tidak mengubah baris B (cek via `basePrisma`); `POST /api/orders` dengan `ordererCustomerId = <customer B>` → 404 `"Data tidak ditemukan di brand aktif"`; `GET /api/orders/export/excel` → file xlsx yang setelah dibaca `xlsx` tidak memuat id order B; `GET /api/reports/transactions` total sama dengan total yang dihitung hanya dari order brand default; `GET /api/shop` mengembalikan nama brand default, bukan B; role kustom tanpa `order.read` → `GET /api/orders` 403.
- [ ] **Step 2: Jalankan test** — Expected: FAIL.
- [ ] **Step 3: Implementasi** sesuai tabel; hapus `server/http/roles.ts`.
- [ ] **Step 4: Jalankan `npm test`, `npx tsc --noEmit`** — Expected: PASS, 0 error; `grep -rn "roles:" app/api` kosong.
- [ ] **Step 5: Commit** — `feat: guard API routes by permission and isolate data per brand`

---

### Task 7: API Role, Permission, Anggota

**Files:**
- Create: `server/modules/role/{model,service}.ts`, `server/modules/member/{model,service}.ts`, `app/api/permissions/route.ts`, `app/api/roles/route.ts`, `app/api/roles/[id]/route.ts`, `app/api/members/route.ts`, `app/api/members/[userId]/route.ts`, `tests/rbac/roles.test.ts`, `tests/rbac/members.test.ts`

**Interfaces:**
- Consumes: `BrandAccess`, `createHandler` ctx `access`/`brandId`, `PERMISSIONS`, `OWNER_ROLE_NAME`.
- Produces (semua di brand aktif, respons `ServiceResponse`):
  - `GET /api/permissions` (`role.manage`) → `{ resource: string; permissions: { code; action; description }[] }[]`.
  - `GET /api/roles` (`role.manage`) → `{ id; name; isDefault; isOwner: boolean; memberCount: number; permissionCodes: string[] }[]`; `POST` body `{ name: string(1..50); permissionCodes: string[] }` → 201; `GET/PUT/DELETE /api/roles/[id]`.
  - `GET /api/members` (`user.invite`) → `{ userId; fullname; email; phoneNumber; role: { id; name } }[]`; `POST` body `{ email; fullname?; phoneNumber?; password?(min 8); roleId }` (email belum terdaftar → `fullname` & `password` wajib, user dibuat dengan bcrypt cost 10; sudah terdaftar → ditautkan; sudah anggota → 409); `PUT /api/members/[userId]` body `{ roleId }`; `DELETE /api/members/[userId]`.
  - Aturan (masing-masing 400/403 dengan pesan jelas): kode tidak dikenal → 400; nama role duplikat di brand → 409; role Owner tidak bisa diubah/dihapus; role `isDefault` tidak bisa dihapus; role masih dipakai anggota tidak bisa dihapus; memberi role / menyusun role berisi permission yang tidak dimiliki pelaku → 403; memberi/mencabut role Owner hanya oleh pemegang role Owner atau platform admin → 403; pelaku tidak bisa mengubah role atau mengeluarkan dirinya sendiri → 403; mengeluarkan/menurunkan Owner terakhir → 400.

- [ ] **Step 1: Tulis `roles.test.ts`** — Owner membuat role `Kasir` dengan `["order.read","order.create"]` → 201; duplikat → 409; kode `"x.y"` → 400; PUT role Owner → 403/400; DELETE `Admin` → 400 (default); DELETE `Kasir` saat dipakai anggota → 400; user dengan role kustom `Pengelola` berisi `role.manage` tapi tanpa `order.delete` membuat role berisi `order.delete` → 403; `GET /api/permissions` dikelompokkan, total kode = `PERMISSIONS.length`.
- [ ] **Step 2: Tulis `members.test.ts`** — Owner menambah `kasir1@test.local` (baru) dengan role Kasir → 201, login berhasil dan `permissions` = kode Kasir; menambah `admin2@albana.com` lagi → 409; token admin1 (role Admin, tanpa `user.invite`) ke `GET /api/members` → 403; user dengan role kustom berisi `user.invite` (bukan Owner) memberi role Owner ke kasir1 → 403; Owner mengeluarkan dirinya → 403; Owner terakhir diturunkan ke Admin oleh platform admin → 400; kasir1 `GET /api/customers` → 403, lalu Owner ganti role kasir1 ke Staff → request berikutnya kasir1 `GET /api/customers` → 200 dengan token yang sama; DELETE kasir1 → request berikutnya kasir1 ke `GET /api/orders` 403 tanpa login ulang.
- [ ] **Step 3: Jalankan test** — Expected: FAIL.
- [ ] **Step 4: Implementasi.**
- [ ] **Step 5: Jalankan `npm test`** — Expected: PASS.
- [ ] **Step 6: Commit** — `feat: add role, permission, and member management API`

---

### Task 8: API platform brand

**Files:**
- Create: `server/modules/platform/{model,service}.ts`, `app/api/platform/brands/route.ts`, `app/api/platform/brands/[id]/members/route.ts`, `tests/rbac/platform.test.ts`

**Interfaces:**
- Consumes: `ensureDefaultRoles` (Task 3), `basePrisma`.
- Produces: `GET /api/platform/brands` (`platformAdmin: true`) → `{ id; name; slug; isActive; memberCount }[]`; `POST` body `{ name; slug (regex ^[a-z0-9-]+$); email?; phoneNumber?; address? }` → brand + 3 role default dalam satu transaksi, slug duplikat 409; `POST /api/platform/brands/[id]/members` body sama dengan `POST /api/members` tanpa `roleId` → selalu role Owner brand itu.

- [ ] **Step 1: Tulis `platform.test.ts`** — admin1 → 403 `"Forbidden - hanya platform admin"`; superadmin membuat brand `brand-c` → 201 dan brand punya role Owner/Admin/Staff; slug sama → 409; tambah Owner `owner-c@test.local` → user itu login dapat `brands` berisi `brand-c` dengan role Owner dan bisa `POST /api/categories` di brand-c.
- [ ] **Step 2: Jalankan test** — Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan `npm test`** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: add platform brand management API`

---

### Task 9: Frontend — sesi brand & permission

**Files:**
- Create: `lib/permissions.ts`, `hooks/usePermissions.ts`, `app/(auth)/select-brand/page.tsx`, `components/layout/BrandSwitcher.tsx`, `lib/services/brand.service.ts`
- Modify: `lib/services/auth.service.ts` & `types/api.ts` (bentuk `current` baru), `components/auths/AuthForm.tsx` (hapus `RegisterForm`; setelah login: `brands.length > 1` dan token tanpa brand → `/select-brand`), `components/layout/Header.tsx` (BrandSwitcher bila `brands.length > 1`; label role = `role`), `components/layout/Sidebar.tsx` (menu disaring permission), `app/(dashboard)/report/page.tsx`, `components/expenses/ExpensesStats.tsx`, `components/dashboards/StatGrid.tsx`, `components/product/ProductTable.tsx`, `components/product/VariantCards.tsx`, `components/dashboards/WelcomeCard.tsx`, `app/(dashboard)/profile/page.tsx`, `components/setting/user-profile/UserProfileForm.tsx`, `schemas/zod.schemas.ts` (hapus skema register)
- Delete: `app/(auth)/register/page.tsx`

**Interfaces:**
- Consumes: `GET /api/auth/current`, `POST /api/auth/switch-brand`.
- Produces: `usePermissions(): { can: (code: string) => boolean; permissions: string[]; isPlatformAdmin: boolean; activeBrand; brands; role: string | null; isLoading: boolean }`; `switchBrand(brandId: string): Promise<void>` (simpan token baru via `saveToken`, `queryClient.clear()`, `router.refresh()`).
- Pengganti cek superadmin: financial (dashboard StatGrid, ExpensesStats, report SummaryHeader/ProfitCards/expenses) → `can("report.transactions.view")`; grafik order & pengeluaran di report → `can("report.orders.view")`; kolom/aksi superadmin di `ProductTable`/`VariantCards` → `can("category.update")`. Sidebar: Order→`order.read`, Product→`product.read`, Customers→`customer.read`, Report→salah satu `report.*.view`, Expenses→`expense.read`, Settings→`shop.manage` atau salah satu `payment-method.read|delivery-place.read|sales-channel.read`, Role Access→`role.manage` atau `user.invite`, Platform→`isPlatformAdmin`.

- [ ] **Step 1: Implementasi** sesuai Interfaces.
- [ ] **Step 2: Verifikasi** `npx tsc --noEmit` & `npm run build` lolos; `grep -rni "superadmin" app components hooks lib --include=*.tsx --include=*.ts` hanya tersisa di seeder/teks tidak relevan (tidak ada pengecekan role).
- [ ] **Step 3: Verifikasi manual** dengan `npm run dev` pada DB test seeded (skill `run`): login `admin1@albana.com` → dashboard tanpa angka finansial, tanpa menu Role Access; login `superadmin@albana.com` → angka finansial tampil, menu Role Access & Platform tampil; buat brand kedua untuk superadmin via API → BrandSwitcher muncul dan switch mengganti data customers. Ambil screenshot kedua kondisi.
- [ ] **Step 4: Commit** — `feat: permission-based UI and brand switching`

---

### Task 10: Frontend — halaman Role Access & Platform Brands

**Files:**
- Create: `app/(dashboard)/role-access/page.tsx` (ganti stub), `components/role-access/{RoleList,RoleForm,PermissionMatrix,MemberList,MemberForm}.tsx`, `app/(dashboard)/platform/brands/page.tsx`, `components/platform/{BrandList,BrandForm,BrandOwnerForm}.tsx`, `lib/services/{role,member,platform}.service.ts`, `hooks/{useRoles,useMembers,usePlatformBrands}.ts`

**Interfaces:**
- Consumes: API Task 7 & 8; `usePermissions` (Task 9).
- Produces: UI memakai komponen yang ada di `components/ui` dan pola React Query di `hooks/` yang sudah ada. `/role-access`: tab **Role** (tampil bila `can("role.manage")`) dan **Anggota** (`can("user.invite")`); `PermissionMatrix` = baris per resource, kolom per action, checkbox; checkbox untuk permission yang tidak dimiliki pelaku dinonaktifkan; role Owner tampil read-only. Pesan error API ditampilkan via toast yang sudah ada (`hooks/use-toast.ts`). `/platform/brands` hanya bila `isPlatformAdmin`, selain itu redirect `/dashboard`.

- [ ] **Step 1: Implementasi.**
- [ ] **Step 2: Verifikasi** `npm run build` lolos.
- [ ] **Step 3: Verifikasi manual** (skill `run`, DB test seeded): sebagai superadmin buat role `Kasir` (order.read + order.create), tambah anggota baru dengan role itu, login sebagai anggota itu → sidebar hanya Order (+Dashboard), `POST` produk tidak tersedia; sebagai superadmin buat brand baru + Owner di `/platform/brands`. Screenshot tiap layar.
- [ ] **Step 4: Commit** — `feat: role access and platform brand management pages`

---

### Task 11: Verifikasi akhir & dokumentasi

**Files:**
- Modify: `README.md` (bagian Arsitektur: runner `db:migrate` + `--baseline 005_penyesuaian.sql` untuk DB produksi lama, `db:seed`, `npm test` + `TEST_DATABASE_URL`, catatan transisi Express: default `brand_id` dicabut nanti, `shop_settings`/`users.role` dibiarkan)

- [ ] **Step 1:** `npm test` (semua PASS), `npx tsc --noEmit` (0 error), `npm run build` (sukses), `npx eslint server app/api scripts tests` (0 error baru dari kode yang ditulis di plan ini).
- [ ] **Step 2:** Simulasi DB produksi: buat DB `albana_prodsim_test`, jalankan 001–005 + data contoh (seperti Task 2 kasus baseline), lalu `DATABASE_POOL_URL=<prodsim> npm run db:migrate -- --baseline 005_penyesuaian.sql --yes` diikuti `npm run db:migrate -- --yes` → 006–008 `✓`; `db:migrate:status` `Belum: 0`.
- [ ] **Step 3:** Update README, commit — `docs: document migration runner, RBAC, and multi-brand setup`
