-- 007: backfill brand default `albana-clodi` untuk data lama (single-brand) + katalog permission & role default.
-- Semua perintah idempotent (ON CONFLICT / WHERE ... IS NULL), aman dijalankan ulang.
-- Katalog permission & role HARUS sama dengan server/rbac/catalog.ts (PERMISSIONS, DEFAULT_ROLES) — dicek oleh
-- tests/migrate/multi-brand.test.ts. Seeder (rolePermissionSeeder) tetap bisa dijalankan di atasnya (upsert).

-- Brand default, diambil dari shop_settings terbaru (bila ada); bila tidak ada, nama "Albana Clodi".
INSERT INTO "brands" ("id", "name", "slug", "description", "email", "phone_number", "address", "owner", "logo", "banner", "is_active", "updated_at")
SELECT gen_random_uuid(), COALESCE(NULLIF(s."name", ''), 'Albana Clodi'), 'albana-clodi', s."description", s."email",
       s."phone_number", s."address", s."owner", s."logo", s."banner", true, CURRENT_TIMESTAMP
FROM (SELECT 1) AS one
LEFT JOIN LATERAL (
    SELECT * FROM "shop_settings" ORDER BY "updated_at" DESC NULLS LAST, "created_at" DESC NULLS LAST LIMIT 1
) AS s ON true
ON CONFLICT ("slug") DO NOTHING;

-- Data lama masuk ke brand default.
UPDATE "categories" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "customers" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "delivery_places" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "expenses" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "orders" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "payment_methods" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "products" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;
UPDATE "sales_channels" SET "brand_id" = (SELECT "id" FROM "brands" WHERE "slug" = 'albana-clodi') WHERE "brand_id" IS NULL;

-- Katalog permission (= PERMISSIONS di server/rbac/catalog.ts).
INSERT INTO "permissions" ("id", "code", "resource", "action", "description")
SELECT gen_random_uuid(), v."code", v."resource", v."action", v."description"
FROM (VALUES
    ('auth.me', 'auth', 'me', 'Melihat profil user yang sedang login'),
    ('auth.update-profile', 'auth', 'update-profile', 'Mengubah profil user yang sedang login'),
    ('product.create', 'product', 'create', 'Membuat produk'),
    ('product.read', 'product', 'read', 'Melihat produk'),
    ('product.update', 'product', 'update', 'Mengubah produk'),
    ('product.delete', 'product', 'delete', 'Menghapus produk'),
    ('product.export', 'product', 'export', 'Export produk'),
    ('product.import', 'product', 'import', 'Import produk'),
    ('category.create', 'category', 'create', 'Membuat kategori'),
    ('category.read', 'category', 'read', 'Melihat kategori'),
    ('category.update', 'category', 'update', 'Mengubah kategori'),
    ('category.delete', 'category', 'delete', 'Menghapus kategori'),
    ('customer.create', 'customer', 'create', 'Membuat customer'),
    ('customer.read', 'customer', 'read', 'Melihat customer'),
    ('customer.update', 'customer', 'update', 'Mengubah customer'),
    ('customer.delete', 'customer', 'delete', 'Menghapus customer'),
    ('customer.export', 'customer', 'export', 'Export customer'),
    ('customer.import', 'customer', 'import', 'Import customer'),
    ('order.create', 'order', 'create', 'Membuat order'),
    ('order.read', 'order', 'read', 'Melihat order'),
    ('order.update', 'order', 'update', 'Mengubah order'),
    ('order.delete', 'order', 'delete', 'Menghapus order'),
    ('order.cancel', 'order', 'cancel', 'Membatalkan order'),
    ('order.export', 'order', 'export', 'Export order'),
    ('order.import', 'order', 'import', 'Import order'),
    ('expense.create', 'expense', 'create', 'Membuat expense'),
    ('expense.read', 'expense', 'read', 'Melihat expense'),
    ('expense.update', 'expense', 'update', 'Mengubah expense'),
    ('expense.delete', 'expense', 'delete', 'Menghapus expense'),
    ('expense.export', 'expense', 'export', 'Export expense'),
    ('expense.import', 'expense', 'import', 'Import expense'),
    ('delivery-place.create', 'delivery-place', 'create', 'Membuat tempat pengiriman'),
    ('delivery-place.read', 'delivery-place', 'read', 'Melihat tempat pengiriman'),
    ('delivery-place.update', 'delivery-place', 'update', 'Mengubah tempat pengiriman'),
    ('delivery-place.delete', 'delivery-place', 'delete', 'Menghapus tempat pengiriman'),
    ('payment-method.create', 'payment-method', 'create', 'Membuat metode pembayaran'),
    ('payment-method.read', 'payment-method', 'read', 'Melihat metode pembayaran'),
    ('payment-method.update', 'payment-method', 'update', 'Mengubah metode pembayaran'),
    ('payment-method.delete', 'payment-method', 'delete', 'Menghapus metode pembayaran'),
    ('sales-channel.create', 'sales-channel', 'create', 'Membuat channel penjualan'),
    ('sales-channel.read', 'sales-channel', 'read', 'Melihat channel penjualan'),
    ('sales-channel.update', 'sales-channel', 'update', 'Mengubah channel penjualan'),
    ('sales-channel.delete', 'sales-channel', 'delete', 'Menghapus channel penjualan'),
    ('region.read', 'region', 'read', 'Melihat data wilayah'),
    ('shipping-cost.calculate', 'shipping-cost', 'calculate', 'Menghitung ongkos kirim'),
    ('receipt.view', 'receipt', 'view', 'Melihat receipt'),
    ('shop.manage', 'shop', 'manage', 'Mengelola profil brand/toko'),
    ('role.manage', 'role', 'manage', 'Mengelola role dan permission'),
    ('user.invite', 'user', 'invite', 'Menambahkan user ke brand'),
    ('report.expenses.view', 'report.expenses', 'view', 'Melihat laporan expense'),
    ('report.orders.view', 'report.orders', 'view', 'Melihat laporan order'),
    ('report.products.view', 'report.products', 'view', 'Melihat laporan produk'),
    ('report.transactions.view', 'report.transactions', 'view', 'Melihat laporan transaksi'),
    ('report.payments-transactions.view', 'report.payments-transactions', 'view', 'Melihat laporan transaksi pembayaran'),
    ('report.products-sold.view', 'report.products-sold', 'view', 'Melihat laporan produk terjual')
) AS v("code", "resource", "action", "description")
ON CONFLICT ("code") DO UPDATE
SET "resource" = EXCLUDED."resource", "action" = EXCLUDED."action", "description" = EXCLUDED."description";

-- Role default brand albana-clodi.
INSERT INTO "roles" ("id", "brand_id", "name", "is_default", "updated_at")
SELECT gen_random_uuid(), b."id", r."name", true, CURRENT_TIMESTAMP
FROM "brands" b
CROSS JOIN (VALUES ('Owner'), ('Admin'), ('Staff')) AS r("name")
WHERE b."slug" = 'albana-clodi'
ON CONFLICT ("brand_id", "name") DO UPDATE SET "is_default" = true;

-- Owner: semua permission.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "brands" b ON b."id" = r."brand_id" AND b."slug" = 'albana-clodi'
CROSS JOIN "permissions" p
WHERE r."name" = 'Owner'
ON CONFLICT DO NOTHING;

-- Admin & Staff: daftar eksplisit (= DEFAULT_ROLES di server/rbac/catalog.ts).
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
    ('Admin', 'auth.me'),
    ('Admin', 'auth.update-profile'),
    ('Admin', 'product.create'),
    ('Admin', 'product.read'),
    ('Admin', 'product.update'),
    ('Admin', 'product.delete'),
    ('Admin', 'product.export'),
    ('Admin', 'product.import'),
    ('Admin', 'customer.create'),
    ('Admin', 'customer.read'),
    ('Admin', 'customer.update'),
    ('Admin', 'customer.delete'),
    ('Admin', 'customer.export'),
    ('Admin', 'customer.import'),
    ('Admin', 'order.create'),
    ('Admin', 'order.read'),
    ('Admin', 'order.update'),
    ('Admin', 'order.delete'),
    ('Admin', 'order.cancel'),
    ('Admin', 'order.export'),
    ('Admin', 'order.import'),
    ('Admin', 'expense.create'),
    ('Admin', 'expense.read'),
    ('Admin', 'expense.update'),
    ('Admin', 'expense.delete'),
    ('Admin', 'expense.export'),
    ('Admin', 'expense.import'),
    ('Admin', 'delivery-place.create'),
    ('Admin', 'delivery-place.read'),
    ('Admin', 'delivery-place.update'),
    ('Admin', 'delivery-place.delete'),
    ('Admin', 'payment-method.create'),
    ('Admin', 'payment-method.read'),
    ('Admin', 'payment-method.update'),
    ('Admin', 'payment-method.delete'),
    ('Admin', 'sales-channel.create'),
    ('Admin', 'sales-channel.read'),
    ('Admin', 'sales-channel.update'),
    ('Admin', 'sales-channel.delete'),
    ('Admin', 'region.read'),
    ('Admin', 'shipping-cost.calculate'),
    ('Admin', 'receipt.view'),
    ('Admin', 'report.expenses.view'),
    ('Admin', 'report.products.view'),
    ('Admin', 'report.payments-transactions.view'),
    ('Admin', 'report.products-sold.view'),
    ('Staff', 'auth.me'),
    ('Staff', 'auth.update-profile'),
    ('Staff', 'product.read'),
    ('Staff', 'category.read'),
    ('Staff', 'customer.create'),
    ('Staff', 'customer.read'),
    ('Staff', 'customer.update'),
    ('Staff', 'order.create'),
    ('Staff', 'order.read'),
    ('Staff', 'order.update'),
    ('Staff', 'delivery-place.read'),
    ('Staff', 'payment-method.read'),
    ('Staff', 'sales-channel.read'),
    ('Staff', 'region.read'),
    ('Staff', 'shipping-cost.calculate'),
    ('Staff', 'receipt.view')
) AS v("role_name", "code")
JOIN "brands" b ON b."slug" = 'albana-clodi'
JOIN "roles" r ON r."brand_id" = b."id" AND r."name" = v."role_name"
JOIN "permissions" p ON p."code" = v."code"
ON CONFLICT DO NOTHING;

-- Tautkan user lama ke brand default: SUPERADMIN → Owner, ADMIN → Admin (tautan yang sudah ada tidak ditimpa).
INSERT INTO "user_brand_roles" ("id", "user_id", "brand_id", "role_id")
SELECT gen_random_uuid(), u."id", b."id", r."id"
FROM "users" u
JOIN "brands" b ON b."slug" = 'albana-clodi'
JOIN "roles" r ON r."brand_id" = b."id"
     AND r."name" = CASE u."role" WHEN 'SUPERADMIN' THEN 'Owner' WHEN 'ADMIN' THEN 'Admin' END
ON CONFLICT ("user_id", "brand_id") DO NOTHING;

UPDATE "users" SET "is_platform_admin" = true WHERE "role" = 'SUPERADMIN' AND "is_platform_admin" = false;
