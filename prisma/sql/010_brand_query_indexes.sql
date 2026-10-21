-- 010: index untuk pola query per brand. Sejak scoping otomatis (server/config/prisma.ts) setiap query model
-- ber-brand memakai `WHERE brand_id = $1`, jadi index komposit diawali brand_id lalu kolom filter tanggal / urutan
-- yang dipakai service (rincian query → index: .superpowers/sdd/2026-10-21-multi-brand-rbac/minors-report.md, I1).
-- Index tunggal brand_id dari 006 sengaja dibiarkan (tidak di-DROP) walau kini menjadi prefiks index komposit.
--
-- PERHATIAN: dijalankan di dalam transaksi oleh runner sehingga TIDAK memakai CONCURRENTLY. CREATE INDEX mengunci
-- tulis (INSERT/UPDATE/DELETE) tabelnya selama index dibangun — untuk tabel besar jalankan di jam sepi.
-- Butuh extension pg_trgm (trusted sejak PostgreSQL 13: cukup hak CREATE pada database).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- orders: list order (filter order_date, urut created_at DESC, id DESC + cursor created_at) dan laporan
-- (filter created_at, urut created_at DESC).
CREATE INDEX IF NOT EXISTS "orders_brand_id_order_date_idx" ON "orders"("brand_id", "order_date");
CREATE INDEX IF NOT EXISTS "orders_brand_id_created_at_idx" ON "orders"("brand_id", "created_at");

-- customers: list (filter & urut default created_at, sort=name), search ILIKE name/email/phone/address.
CREATE INDEX IF NOT EXISTS "customers_brand_id_created_at_idx" ON "customers"("brand_id", "created_at");
CREATE INDEX IF NOT EXISTS "customers_brand_id_name_idx" ON "customers"("brand_id", "name");
CREATE INDEX IF NOT EXISTS "customers_name_email_phone_number_address_idx" ON "customers"
    USING GIN ("name" gin_trgm_ops, "email" gin_trgm_ops, "phone_number" gin_trgm_ops, "address" gin_trgm_ops);

-- products: list & export (filter created_at, urut created_at DESC).
CREATE INDEX IF NOT EXISTS "products_brand_id_created_at_idx" ON "products"("brand_id", "created_at");

-- expenses: list, export & laporan (filter created_at, urut created_at DESC).
CREATE INDEX IF NOT EXISTS "expenses_brand_id_created_at_idx" ON "expenses"("brand_id", "created_at");

-- role_permissions: PK (role_id, permission_id) sudah melayani lookup per role; index ini untuk sisi permission
-- (FK ON DELETE CASCADE dari permissions dan "role mana yang punya permission X").
CREATE INDEX IF NOT EXISTS "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");
