-- 012: role Admin bawaan mendapat kembali akses baca kategori & laporan order.
-- Sebelum migrasi multi-brand, `authorizeRoles` tidak memeriksa daftar role, sehingga Admin lama bisa membaca
-- /categories dan /reports/orders. 007 memberi Admin daftar tanpa kedua kode ini; file ini menambahkannya ke setiap
-- role bernama 'Admin' yang masih bawaan (is_default = true), di semua brand. Role kustom tidak disentuh.
-- Idempoten (ON CONFLICT DO NOTHING). Harus sinkron dengan DEFAULT_ROLES di server/rbac/catalog.ts.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" = 'Admin'
  AND r."is_default" = true
  AND p."code" IN ('category.read', 'report.orders.view')
ON CONFLICT DO NOTHING;
