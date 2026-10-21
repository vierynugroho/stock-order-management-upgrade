-- 013: role bawaan per brand menjadi "Brand Admin" (dulu Owner, semua permission) dan "Brand User" (dulu Staff).
-- Role bawaan "Admin" TIDAK dihapus: dijadikan role kustom (is_default = false) dengan nama & permission tetap, sehingga
-- anggota yang memakainya tidak berubah aksesnya. Role diganti nama di tempat (id tetap), jadi tautan user_brand_roles
-- tidak perlu dipindah. "Superadmin" adalah level platform (users.is_platform_admin), bukan role per brand.
-- Idempoten: dijalankan ulang tidak mengubah apa pun. Harus sinkron dengan DEFAULT_ROLES di server/rbac/catalog.ts.

-- 1. Role kustom yang kebetulan bernama "Brand Admin"/"Brand User" diberi akhiran agar tidak bentrok unique
--    (brand_id, name) dengan role bawaan hasil rename di langkah 2.
UPDATE "roles"
SET "name" = "name" || ' (kustom)', "updated_at" = CURRENT_TIMESTAMP
WHERE "is_default" = false
  AND "name" IN ('Brand Admin', 'Brand User');

-- 2. Owner → Brand Admin, Staff → Brand User (hanya role bawaan; dilewati bila brand sudah punya nama barunya).
UPDATE "roles" r
SET "name" = 'Brand Admin', "updated_at" = CURRENT_TIMESTAMP
WHERE r."name" = 'Owner'
  AND r."is_default" = true
  AND NOT EXISTS (SELECT 1 FROM "roles" x WHERE x."brand_id" = r."brand_id" AND x."name" = 'Brand Admin');

UPDATE "roles" r
SET "name" = 'Brand User', "updated_at" = CURRENT_TIMESTAMP
WHERE r."name" = 'Staff'
  AND r."is_default" = true
  AND NOT EXISTS (SELECT 1 FROM "roles" x WHERE x."brand_id" = r."brand_id" AND x."name" = 'Brand User');

-- 3. Admin bawaan → role kustom warisan (nama & permission tetap).
UPDATE "roles"
SET "is_default" = false, "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Admin'
  AND "is_default" = true;

-- 4. Brand Admin selalu memegang semua permission katalog.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" = 'Brand Admin'
  AND r."is_default" = true
ON CONFLICT DO NOTHING;
