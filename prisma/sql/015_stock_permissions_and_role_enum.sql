-- 015: izin stok terpisah + nilai enum "Roles" untuk role brand.
-- - Katalog: product.stock-increase & product.stock-decrease (harus sama dengan PERMISSIONS di server/rbac/catalog.ts).
--   Mengubah stok varian yang SUDAH ADA pada update produk kini butuh izin ini (naik → increase, turun → decrease).
-- - Grant: Brand Admin bawaan (semua brand) selalu semua kode; role kustom warisan "Admin" hanya stock-increase (aturan
--   lama: Admin boleh menaikkan, tidak boleh mengurangi stok; = LEGACY_ADMIN_PERMISSIONS). Brand User & role kustom
--   lain tidak diberi.
-- - Enum "Roles": BRAND_ADMIN & BRAND_USER (ADMIN & SUPERADMIN tetap untuk Express lama). Nilai baru TIDAK dipakai di
--   file ini (ALTER TYPE … ADD VALUE di dalam transaksi: nilai baru belum bisa dipakai sebelum commit).
-- - users.role = SUPERADMIN untuk semua platform admin (tidak memakai nilai enum baru).
-- Idempoten.

ALTER TYPE "Roles" ADD VALUE IF NOT EXISTS 'BRAND_ADMIN';
ALTER TYPE "Roles" ADD VALUE IF NOT EXISTS 'BRAND_USER';

INSERT INTO "permissions" ("id", "code", "resource", "action", "description")
SELECT gen_random_uuid(), v."code", v."resource", v."action", v."description"
FROM (VALUES
    ('product.stock-increase', 'product', 'stock-increase', 'Menambah stok varian produk yang sudah ada'),
    ('product.stock-decrease', 'product', 'stock-decrease', 'Mengurangi stok varian produk yang sudah ada')
) AS v("code", "resource", "action", "description")
ON CONFLICT ("code") DO UPDATE
SET "resource" = EXCLUDED."resource", "action" = EXCLUDED."action", "description" = EXCLUDED."description";

-- Brand Admin bawaan selalu memegang semua permission katalog.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" = 'Brand Admin'
  AND r."is_default" = true
ON CONFLICT DO NOTHING;

-- Role kustom warisan "Admin": hanya menambah stok.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."code" = 'product.stock-increase'
WHERE r."name" = 'Admin'
  AND r."is_default" = false
ON CONFLICT DO NOTHING;

UPDATE "users"
SET "role" = 'SUPERADMIN'
WHERE "is_platform_admin"
  AND "role" IS DISTINCT FROM 'SUPERADMIN';
