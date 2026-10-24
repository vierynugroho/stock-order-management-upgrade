// Test migrasi multi-brand (006–013): skema akhir = schema.prisma, backfill brand default dari data lama,
// idempoten bila dijalankan ulang, FK brand_id RESTRICT, index query per brand, katalog permission identik dengan
// server/rbac/catalog.ts, dan 013 (Owner/Staff bawaan → Brand Admin/Brand User, Admin bawaan → role kustom).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type pg from "pg";
import { applyPending, readMigrationFiles } from "../../scripts/lib/migrator.mjs";
import { DEFAULT_ROLES, LEGACY_ADMIN_PERMISSIONS, PERMISSIONS } from "../../server/rbac/catalog";
import { migrateTestDb, resetDatabase, TEST_DB_URL, withClient } from "../helpers/db";

const BRAND_TABLES = [
  "categories",
  "customers",
  "delivery_places",
  "expenses",
  "orders",
  "payment_methods",
  "products",
  "sales_channels",
];

/** Satu-satunya sisa diff yang diizinkan: DEFAULT transisi brand_id (tidak bisa diekspresikan di schema.prisma). */
const ALLOWED_DIFF = BRAND_TABLES.map((t) => `ALTER TABLE "${t}" ALTER COLUMN "brand_id" DROP DEFAULT;`).sort();

function schemaDiffStatements() {
  const out = execFileSync(
    "npx",
    ["prisma", "migrate", "diff", "--from-url", TEST_DB_URL, "--to-schema-datamodel", "prisma/schema.prisma", "--script"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  return out
    .split("\n")
    .filter((l) => !/^\s*--/.test(l))
    .join("\n")
    .split(";")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((s) => `${s};`)
    .sort();
}

const sqlFile = (name: string) => readFileSync(join("prisma/sql", name), "utf8");

const count = (c: pg.Client, table: string) =>
  c.query(`SELECT count(*)::int AS n FROM ${table}`).then((r) => r.rows[0].n as number);

const defaultBrand = (c: pg.Client) =>
  c.query("SELECT id, name FROM brands WHERE slug = 'albana-clodi'").then((r) => r.rows[0] as { id: string; name: string });

/** Jalankan hanya file migrasi dengan nama < `before` (mis. "006" = 001–005, kondisi DB sebelum multi-brand). */
async function migrateBefore(c: pg.Client, before: string, expectedFiles: number) {
  const dir = mkdtempSync(join(tmpdir(), "albana-legacy-"));
  try {
    for (const f of readMigrationFiles().filter((f) => f.name < before)) copyFileSync(join("prisma/sql", f.name), join(dir, f.name));
    assert.equal(readMigrationFiles(dir).length, expectedFiles);
    return await applyPending(c, { dir, appliedBy: "test" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Kondisi DB produksi sebelum multi-brand (001–005). */
const migrateLegacyOnly = (c: pg.Client) => migrateBefore(c, "006", 5);

/** Snapshot role (+ jumlah permission) per brand, untuk membandingkan sebelum/sesudah 013 dijalankan ulang. */
const roleSnapshot = (c: pg.Client) =>
  c
    .query(
      `SELECT r.id, r.brand_id, r.name, r.is_default, count(rp.permission_id)::int AS n
       FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
       GROUP BY r.id ORDER BY r.brand_id, r.name`,
    )
    .then((r) => r.rows);

describe("migrasi multi-brand 006–013", () => {
  it("fresh: 001–013 menghasilkan skema = schema.prisma (selain DEFAULT transisi brand_id)", async () => {
    await migrateTestDb();
    // sql_migrations adalah tabel milik runner, bukan bagian schema.prisma.
    await withClient((c) => c.query("DROP TABLE sql_migrations"));
    assert.deepEqual(schemaDiffStatements(), ALLOWED_DIFF);
  });

  it("idempoten: 006–008 dijalankan ulang tanpa error dan tanpa menambah baris", async () => {
    // Sampai 012 saja: 007 menulis role bernama Owner/Admin/Staff, yang oleh 013 sudah di-rename (runner tidak pernah
    // menjalankan ulang file yang sudah tercatat, jadi 007 tidak pernah berjalan setelah 013 di produksi).
    await resetDatabase();
    await withClient(async (c) => {
      await migrateBefore(c, "013", 12);
      const before = { roles: await count(c, "roles"), permissions: await count(c, "permissions"), rp: await count(c, "role_permissions") };
      for (const name of ["006_multi_brand_rbac.sql", "007_default_brand_backfill.sql", "008_brand_id_not_null.sql"]) {
        await c.query(sqlFile(name));
      }
      assert.deepEqual(
        { roles: await count(c, "roles"), permissions: await count(c, "permissions"), rp: await count(c, "role_permissions") },
        before,
      );
      assert.equal(await count(c, "brands"), 1);
    });
  });

  it("009: FK brand_id SET NULL (hasil db push lama) dibuat ulang jadi RESTRICT; dijalankan ulang tanpa error", async () => {
    await migrateTestDb();
    await withClient(async (c) => {
      const fk = () =>
        c
          .query("SELECT confdeltype, confupdtype FROM pg_constraint WHERE conname = 'categories_brand_id_fkey'")
          .then((r) => r.rows[0] as { confdeltype: string; confupdtype: string });
      assert.deepEqual(await fk(), { confdeltype: "r", confupdtype: "c" });
      await c.query(`
        ALTER TABLE categories ALTER COLUMN brand_id DROP NOT NULL;
        ALTER TABLE categories DROP CONSTRAINT categories_brand_id_fkey;
        ALTER TABLE categories ADD CONSTRAINT categories_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brands(id)
          ON DELETE SET NULL ON UPDATE CASCADE;
        ALTER TABLE categories ALTER COLUMN brand_id SET NOT NULL;
      `);
      assert.equal((await fk()).confdeltype, "n");
      await c.query(sqlFile("009_brand_fk_restrict.sql"));
      assert.deepEqual(await fk(), { confdeltype: "r", confupdtype: "c" });
      await c.query(sqlFile("009_brand_fk_restrict.sql"));
      assert.deepEqual(await fk(), { confdeltype: "r", confupdtype: "c" });
      const { rows } = await c.query(
        "SELECT conname FROM pg_constraint WHERE conname = ANY($1) AND confdeltype = 'r' AND confupdtype = 'c'",
        [BRAND_TABLES.map((t) => `${t}_brand_id_fkey`)],
      );
      assert.equal(rows.length, 8);
    });
  });

  it("010–011: index query per brand ada (termasuk trigram GIN customers, user_brand_roles.brand_id)", async () => {
    await migrateTestDb();
    await withClient(async (c) => {
      const { rows } = await c.query("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'");
      const defs = new Map(rows.map((r) => [r.indexname as string, r.indexdef as string]));
      for (const name of [
        "orders_brand_id_order_date_idx",
        "orders_brand_id_created_at_idx",
        "customers_brand_id_created_at_idx",
        "customers_brand_id_name_idx",
        "customers_name_email_phone_number_address_idx",
        "products_brand_id_created_at_idx",
        "expenses_brand_id_created_at_idx",
        "role_permissions_permission_id_idx",
        "user_brand_roles_brand_id_idx",
      ]) {
        assert.ok(defs.has(name), name);
      }
      assert.match(defs.get("customers_name_email_phone_number_address_idx") ?? "", /USING gin .*gin_trgm_ops/);
      // Dijalankan ulang tanpa error (IF NOT EXISTS).
      await c.query(sqlFile("010_brand_query_indexes.sql"));
      await c.query(sqlFile("011_user_brand_roles_brand_index.sql"));
    });
  });

  it("katalog: kode permission di DB = PERMISSIONS", async () => {
    await migrateTestDb();
    await withClient(async (c) => {
      const { rows } = await c.query("SELECT code FROM permissions");
      assert.deepEqual(rows.map((r) => r.code).sort(), PERMISSIONS.map((p) => p.code).sort());
      for (const role of DEFAULT_ROLES) {
        const { rows: granted } = await c.query(
          `SELECT p.code FROM role_permissions rp
           JOIN roles r ON r.id = rp.role_id JOIN brands b ON b.id = r.brand_id JOIN permissions p ON p.id = rp.permission_id
           WHERE b.slug = 'albana-clodi' AND r.name = $1`,
          [role.name],
        );
        const expected = role.permissions === "ALL" ? PERMISSIONS.map((p) => p.code) : role.permissions;
        assert.deepEqual(granted.map((r) => r.code).sort(), [...expected].sort(), role.name);
      }
      // Setelah 013: Admin hasil backfill = role kustom warisan dengan set permission Admin lama.
      const { rows: legacy } = await c.query(
        `SELECT r.is_default, array_agg(p.code) AS codes FROM roles r
         JOIN brands b ON b.id = r.brand_id JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
         WHERE b.slug = 'albana-clodi' AND r.name = 'Admin' GROUP BY r.id`,
      );
      assert.equal(legacy.length, 1);
      assert.equal(legacy[0].is_default, false);
      assert.deepEqual([...legacy[0].codes].sort(), [...LEGACY_ADMIN_PERMISSIONS].sort());
      const { rows: defaultNames } = await c.query("SELECT name FROM roles WHERE is_default ORDER BY name");
      assert.deepEqual(defaultNames.map((r) => r.name), DEFAULT_ROLES.map((r) => r.name).sort());

      // 012 idempoten; hanya role 'Admin' bawaan yang diberi kode baru (role kustom bernama Admin tidak).
      const before = await count(c, "role_permissions");
      await c.query(sqlFile("012_admin_default_read_access.sql"));
      assert.equal(await count(c, "role_permissions"), before);
      const { rows: brandRows } = await c.query("SELECT id FROM brands WHERE slug = 'albana-clodi'");
      await c.query("UPDATE roles SET is_default = false WHERE brand_id = $1 AND name = 'Admin'", [brandRows[0].id]);
      await c.query(
        `DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE brand_id = $1 AND name = 'Admin')
         AND permission_id = (SELECT id FROM permissions WHERE code = 'category.read')`,
        [brandRows[0].id],
      );
      await c.query(sqlFile("012_admin_default_read_access.sql"));
      assert.equal(await count(c, "role_permissions"), before - 1);
    });
  });

  it("baseline + data lama: backfill brand default, role, dan tautan user", async () => {
    await resetDatabase();
    await withClient(async (c) => {
      await migrateLegacyOnly(c);
      await c.query(`
        INSERT INTO shop_settings (id, name, email, updated_at) VALUES (gen_random_uuid(), 'Toko X', 'x@toko.id', now());
        INSERT INTO users (id, email, role) VALUES
          ('00000000-0000-0000-0000-000000000001', 'super@x.id', 'SUPERADMIN'),
          ('00000000-0000-0000-0000-000000000002', 'admin@x.id', 'ADMIN'),
          ('00000000-0000-0000-0000-000000000003', 'none@x.id', NULL);
        INSERT INTO categories (id, name, updated_at) VALUES (gen_random_uuid(), 'Gamis', now());
        INSERT INTO customers (id, name, updated_at) VALUES (gen_random_uuid(), 'Budi', now());
        INSERT INTO orders (id, updated_at) VALUES (gen_random_uuid(), now());
      `);

      const applied = await applyPending(c, { appliedBy: "test" });
      assert.deepEqual(applied, [
        "006_multi_brand_rbac.sql",
        "007_default_brand_backfill.sql",
        "008_brand_id_not_null.sql",
        "009_brand_fk_restrict.sql",
        "010_brand_query_indexes.sql",
        "011_user_brand_roles_brand_index.sql",
        "012_admin_default_read_access.sql",
        "013_brand_admin_brand_user_roles.sql",
        "014_branding_and_app_settings.sql",
        "015_stock_permissions_and_role_enum.sql",
      ]);

      const brand = await defaultBrand(c);
      assert.equal(brand.name, "Toko X");

      for (const t of ["categories", "customers", "orders"]) {
        const { rows } = await c.query(`SELECT brand_id FROM ${t}`);
        assert.equal(rows.length, 1, t);
        assert.equal(rows[0].brand_id, brand.id, t);
      }

      const links = await c.query(
        `SELECT u.email, r.name AS role, u.is_platform_admin
         FROM users u
         LEFT JOIN user_brand_roles ubr ON ubr.user_id = u.id AND ubr.brand_id = $1
         LEFT JOIN roles r ON r.id = ubr.role_id
         ORDER BY u.email`,
        [brand.id],
      );
      assert.deepEqual(links.rows, [
        { email: "admin@x.id", role: "Admin", is_platform_admin: false },
        { email: "none@x.id", role: null, is_platform_admin: false },
        { email: "super@x.id", role: "Brand Admin", is_platform_admin: true },
      ]);

      const perms = async (role: string) =>
        (
          await c.query(
            `SELECT p.code FROM role_permissions rp
             JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
             WHERE r.brand_id = $1 AND r.name = $2`,
            [brand.id, role],
          )
        ).rows.map((r) => r.code as string);
      assert.equal((await perms("Brand Admin")).length, PERMISSIONS.length);
      const admin = await perms("Admin");
      // Setelah 012 role Admin hasil backfill = set Admin lama (termasuk category.read & report.orders.view); 013
      // menjadikannya role kustom tanpa mengubah permission.
      assert.deepEqual([...admin].sort(), [...LEGACY_ADMIN_PERMISSIONS].sort());
      assert.ok(admin.includes("category.read"));
      assert.ok(admin.includes("report.orders.view"));
      assert.ok(!admin.includes("category.create"));
      assert.ok(!admin.includes("role.manage"));
      assert.ok((await perms("Brand User")).includes("order.create"));

      const { rows: defaults } = await c.query("SELECT name, is_default FROM roles ORDER BY name");
      assert.deepEqual(defaults, [
        { name: "Admin", is_default: false },
        { name: "Brand Admin", is_default: true },
        { name: "Brand User", is_default: true },
      ]);

      // Express lama menulis tanpa brand_id → DEFAULT transisi mengisi brand default.
      const { rows: inserted } = await c.query(
        "INSERT INTO customers (id, name, updated_at) VALUES (gen_random_uuid(), 'Dari Express', now()) RETURNING brand_id",
      );
      assert.equal(inserted[0].brand_id, brand.id);

      const { rows: nullable } = await c.query(
        `SELECT table_name, is_nullable FROM information_schema.columns
         WHERE table_schema = 'public' AND column_name = 'brand_id' AND table_name = ANY($1)`,
        [BRAND_TABLES],
      );
      assert.equal(nullable.length, 8);
      assert.ok(nullable.every((r) => r.is_nullable === "NO"));

      // Idempoten pada data nyata: perubahan setelah migrasi (tautan ADMIN → Brand User, rename brand) tidak ditimpa
      // bila 006–008 dijalankan ulang.
      await c.query(
        `UPDATE user_brand_roles SET role_id = (SELECT id FROM roles WHERE brand_id = $1 AND name = 'Brand User')
         WHERE user_id = '00000000-0000-0000-0000-000000000002'`,
        [brand.id],
      );
      await c.query("UPDATE brands SET name = 'Toko X Baru' WHERE id = $1", [brand.id]);
      const ubrBefore = await count(c, "user_brand_roles");
      for (const name of ["006_multi_brand_rbac.sql", "007_default_brand_backfill.sql", "008_brand_id_not_null.sql"]) {
        await c.query(sqlFile(name));
      }
      assert.equal(await count(c, "user_brand_roles"), ubrBefore);
      const { rows: staff } = await c.query(
        `SELECT r.name FROM user_brand_roles ubr JOIN roles r ON r.id = ubr.role_id
         WHERE ubr.user_id = '00000000-0000-0000-0000-000000000002'`,
      );
      assert.deepEqual(staff, [{ name: "Brand User" }]);
      assert.equal((await defaultBrand(c)).name, "Toko X Baru");
      assert.equal(await count(c, "brands"), 1);
    });
  });

  it("013: Owner/Staff bawaan → Brand Admin/Brand User, Admin bawaan → kustom; bentrok nama kustom; idempoten", async () => {
    await resetDatabase();
    await withClient(async (c) => {
      await migrateLegacyOnly(c);
      await c.query(`
        INSERT INTO users (id, email, role) VALUES
          ('00000000-0000-0000-0000-000000000001', 'super@x.id', 'SUPERADMIN'),
          ('00000000-0000-0000-0000-000000000002', 'admin@x.id', 'ADMIN'),
          ('00000000-0000-0000-0000-000000000003', 'staff@x.id', NULL),
          ('00000000-0000-0000-0000-000000000004', 'kustom@x.id', NULL),
          ('00000000-0000-0000-0000-000000000005', 'owner-b@x.id', NULL);
      `);
      await migrateBefore(c, "013", 12);
      const brand = await defaultBrand(c);
      const roleId = (brandId: string, name: string) =>
        c.query("SELECT id FROM roles WHERE brand_id = $1 AND name = $2", [brandId, name]).then((r) => r.rows[0].id as string);
      const codesOf = (id: string) =>
        c
          .query("SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1", [id])
          .then((r) => r.rows.map((x) => x.code as string).sort());

      // Brand kedua (dibuat platform sebelum 013) dengan Owner/Admin/Staff bawaan; Owner-nya kehilangan satu kode.
      const { rows: b2 } = await c.query(
        "INSERT INTO brands (id, name, slug, updated_at) VALUES (gen_random_uuid(), 'Brand B', 'brand-b', now()) RETURNING id",
      );
      const brandB = b2[0].id as string;
      await c.query(
        `INSERT INTO roles (id, brand_id, name, is_default, updated_at)
         SELECT gen_random_uuid(), $1, n, true, now() FROM unnest(ARRAY['Owner', 'Admin', 'Staff']) AS n`,
        [brandB],
      );
      await c.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
         WHERE r.brand_id = $1 AND r.name = 'Owner' AND p.code <> 'role.manage'`,
        [brandB],
      );
      // Brand default: role kustom bernama "Brand Admin" (berisi anggota) & "Brand User" sudah ada → bentrok nama.
      await c.query(
        `INSERT INTO roles (id, brand_id, name, is_default, updated_at) VALUES
           (gen_random_uuid(), $1, 'Brand Admin', false, now()), (gen_random_uuid(), $1, 'Brand User', false, now())`,
        [brand.id],
      );
      const customAdminId = await roleId(brand.id, "Brand Admin");
      const customUserId = await roleId(brand.id, "Brand User");
      await c.query(
        `INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = 'order.read'`,
        [customAdminId],
      );
      const ids = {
        owner: await roleId(brand.id, "Owner"),
        admin: await roleId(brand.id, "Admin"),
        staff: await roleId(brand.id, "Staff"),
        ownerB: await roleId(brandB, "Owner"),
      };
      await c.query(
        `INSERT INTO user_brand_roles (id, user_id, brand_id, role_id) VALUES
           (gen_random_uuid(), '00000000-0000-0000-0000-000000000003', $1, $2),
           (gen_random_uuid(), '00000000-0000-0000-0000-000000000004', $1, $3),
           (gen_random_uuid(), '00000000-0000-0000-0000-000000000005', $4, $5)`,
        [brand.id, ids.staff, customAdminId, brandB, ids.ownerB],
      );
      const adminBefore = await codesOf(ids.admin);
      const staffBefore = await codesOf(ids.staff);

      // Hanya sampai 013 (014+ diuji di branding-stock.test.ts).
      assert.deepEqual(await migrateBefore(c, "014", 13), ["013_brand_admin_brand_user_roles.sql"]);

      const role = (id: string) =>
        c.query("SELECT name, is_default FROM roles WHERE id = $1", [id]).then((r) => r.rows[0] as { name: string; is_default: boolean });
      // Role diganti nama di tempat (id tetap) → anggota ikut tanpa perlu dipindah.
      assert.deepEqual(await role(ids.owner), { name: "Brand Admin", is_default: true });
      assert.deepEqual(await role(ids.staff), { name: "Brand User", is_default: true });
      assert.deepEqual(await role(ids.admin), { name: "Admin", is_default: false });
      assert.deepEqual(await role(customAdminId), { name: "Brand Admin (kustom)", is_default: false });
      assert.deepEqual(await role(customUserId), { name: "Brand User (kustom)", is_default: false });
      assert.deepEqual(await role(ids.ownerB), { name: "Brand Admin", is_default: true });
      assert.deepEqual(
        (await c.query("SELECT name, is_default FROM roles WHERE brand_id = $1 ORDER BY name", [brandB])).rows,
        [
          { name: "Admin", is_default: false },
          { name: "Brand Admin", is_default: true },
          { name: "Brand User", is_default: true },
        ],
      );

      // Permission: Brand Admin lengkap (termasuk yang sempat hilang), Admin & Brand User & role kustom tidak berubah.
      // Katalog di DB saat ini = sebelum 015 (tanpa 2 kode stok).
      const catalogSize = await count(c, "permissions");
      assert.equal(catalogSize, PERMISSIONS.length - 2);
      assert.equal((await codesOf(ids.owner)).length, catalogSize);
      assert.equal((await codesOf(ids.ownerB)).length, catalogSize);
      assert.deepEqual(await codesOf(ids.admin), adminBefore);
      // Sebelum 015: set Admin lama tanpa product.stock-increase (kode itu baru ada sejak 015).
      assert.deepEqual(adminBefore, LEGACY_ADMIN_PERMISSIONS.filter((code) => code !== "product.stock-increase").sort());
      assert.deepEqual(await codesOf(ids.staff), staffBefore);
      assert.deepEqual(await codesOf(customAdminId), ["order.read"]);

      // Anggota: SUPERADMIN lama → Brand Admin, ADMIN lama → Admin kustom, Staff → Brand User, kustom tetap.
      const { rows: links } = await c.query(
        `SELECT u.email, b.slug, r.name FROM user_brand_roles ubr
         JOIN users u ON u.id = ubr.user_id JOIN roles r ON r.id = ubr.role_id JOIN brands b ON b.id = ubr.brand_id
         ORDER BY u.email`,
      );
      assert.deepEqual(links, [
        { email: "admin@x.id", slug: "albana-clodi", name: "Admin" },
        { email: "kustom@x.id", slug: "albana-clodi", name: "Brand Admin (kustom)" },
        { email: "owner-b@x.id", slug: "brand-b", name: "Brand Admin" },
        { email: "staff@x.id", slug: "albana-clodi", name: "Brand User" },
        { email: "super@x.id", slug: "albana-clodi", name: "Brand Admin" },
      ]);

      // Dijalankan ulang → tidak ada perubahan.
      const snapshot = await roleSnapshot(c);
      const ubr = await count(c, "user_brand_roles");
      await c.query(sqlFile("013_brand_admin_brand_user_roles.sql"));
      assert.deepEqual(await roleSnapshot(c), snapshot);
      assert.equal(await count(c, "user_brand_roles"), ubr);
    });
  });

  it("013: brand sudah punya Brand Admin bawaan di samping Owner bawaan → gagal keras, rollback penuh", async () => {
    await resetDatabase();
    await withClient(async (c) => {
      await migrateBefore(c, "013", 12);
      const brand = await defaultBrand(c);
      // Mis. ensureDefaultRoles versi baru sempat berjalan sebelum 013: Brand Admin bawaan sudah ada.
      await c.query(
        "INSERT INTO roles (id, brand_id, name, is_default, updated_at) VALUES (gen_random_uuid(), $1, 'Brand Admin', true, now())",
        [brand.id],
      );
      const before = await roleSnapshot(c);
      await assert.rejects(applyPending(c, { appliedBy: "test" }), /roles_brand_id_name_key|duplicate key/);
      assert.deepEqual(await roleSnapshot(c), before);
      const { rows } = await c.query("SELECT name, is_default FROM roles WHERE brand_id = $1 AND name IN ('Owner', 'Admin') ORDER BY name", [
        brand.id,
      ]);
      assert.deepEqual(rows, [
        { name: "Admin", is_default: true },
        { name: "Owner", is_default: true },
      ]);
      const { rows: recorded } = await c.query("SELECT 1 FROM sql_migrations WHERE filename = '013_brand_admin_brand_user_roles.sql'");
      assert.equal(recorded.length, 0);
    });
  });

  it("013 dijalankan ulang pada DB hasil migrasi penuh → tidak ada perubahan", async () => {
    await migrateTestDb();
    await withClient(async (c) => {
      const snapshot = await roleSnapshot(c);
      await c.query(sqlFile("013_brand_admin_brand_user_roles.sql"));
      assert.deepEqual(await roleSnapshot(c), snapshot);
    });
  });

  it("tanpa shop_settings: brand default bernama \"Albana Clodi\"", async () => {
    await migrateTestDb();
    await withClient(async (c) => assert.equal((await defaultBrand(c)).name, "Albana Clodi"));
  });
});
