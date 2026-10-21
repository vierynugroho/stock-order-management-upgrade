-- 013: role bawaan per brand menjadi "Brand Admin" (dulu Owner, semua permission) dan "Brand User" (dulu Staff).
-- Role bawaan "Admin" TIDAK dihapus: dijadikan role kustom (is_default = false) dengan nama & permission tetap, sehingga
-- anggota yang memakainya tidak berubah aksesnya. Role diganti nama di tempat (id tetap), jadi tautan user_brand_roles
-- tidak perlu dipindah. "Superadmin" adalah level platform (users.is_platform_admin), bukan role per brand.
-- Idempoten: dijalankan ulang tidak mengubah apa pun. Harus sinkron dengan DEFAULT_ROLES di server/rbac/catalog.ts.
--
-- GAGAL KERAS (disengaja): bila sebuah brand sudah memiliki role BAWAAN "Brand Admin" di samping "Owner" bawaan
-- (atau "Brand User" di samping "Staff" — mis. kode baru `ensureDefaultRoles` sempat berjalan sebelum file ini),
-- langkah 2 melanggar unique "roles_brand_id_name_key" dan SELURUH file di-ROLLBACK (tidak dicatat). Ini lebih aman
-- daripada melewati rename diam-diam: Owner yang tertinggal tidak lagi dihitung sebagai Brand Admin (aturan pemberian
-- role & minimal satu Brand Admin), sementara Admin tetap diturunkan.
-- Cara menyelesaikan (manual, per brand yang disebut di error): pindahkan anggota role baru ke role lama
--   UPDATE user_brand_roles SET role_id = <id Owner> WHERE role_id = <id Brand Admin bawaan>;
-- lalu hapus role "Brand Admin" bawaan yang kosong (role_permissions ikut terhapus via CASCADE); sama untuk
-- "Brand User"/"Staff". Setelah itu jalankan ulang `npm run db:migrate`.

-- 1. Role kustom yang kebetulan bernama "Brand Admin"/"Brand User" diberi akhiran agar tidak bentrok unique
--    (brand_id, name) dengan role bawaan hasil rename di langkah 2.
UPDATE "roles"
SET "name" = "name" || ' (kustom)', "updated_at" = CURRENT_TIMESTAMP
WHERE "is_default" = false
  AND "name" IN ('Brand Admin', 'Brand User');

-- 2. Owner → Brand Admin, Staff → Brand User (hanya role bawaan). Sengaja TANPA pengecekan nama yang sudah ada:
--    bentrok dengan role bawaan bernama baru harus gagal keras (lihat header).
UPDATE "roles"
SET "name" = 'Brand Admin', "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Owner'
  AND "is_default" = true;

UPDATE "roles"
SET "name" = 'Brand User', "updated_at" = CURRENT_TIMESTAMP
WHERE "name" = 'Staff'
  AND "is_default" = true;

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
