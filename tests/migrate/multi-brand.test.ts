// Test migrasi multi-brand (006–012): skema akhir = schema.prisma, backfill brand default dari data lama,
// idempoten bila dijalankan ulang, FK brand_id RESTRICT, index query per brand, dan katalog permission identik dengan
// server/rbac/catalog.ts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type pg from "pg";
import { applyPending, readMigrationFiles } from "../../scripts/lib/migrator.mjs";
import { DEFAULT_ROLES, PERMISSIONS } from "../../server/rbac/catalog";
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

/** Reset lalu jalankan hanya 001–005 (kondisi DB produksi sebelum multi-brand). */
async function migrateLegacyOnly(c: pg.Client) {
  const dir = mkdtempSync(join(tmpdir(), "albana-legacy-"));
  try {
    for (const f of readMigrationFiles().filter((f) => f.name < "006")) copyFileSync(join("prisma/sql", f.name), join(dir, f.name));
    assert.equal(readMigrationFiles(dir).length, 5);
    await applyPending(c, { dir, appliedBy: "test" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("migrasi multi-brand 006–011", () => {
  it("fresh: 001–011 menghasilkan skema = schema.prisma (selain DEFAULT transisi brand_id)", async () => {
    await migrateTestDb();
    // sql_migrations adalah tabel milik runner, bukan bagian schema.prisma.
    await withClient((c) => c.query("DROP TABLE sql_migrations"));
    assert.deepEqual(schemaDiffStatements(), ALLOWED_DIFF);
  });

  it("idempoten: 006–008 dijalankan ulang tanpa error dan tanpa menambah baris", async () => {
    await migrateTestDb();
    await withClient(async (c) => {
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
        { email: "super@x.id", role: "Owner", is_platform_admin: true },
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
      assert.equal((await perms("Owner")).length, PERMISSIONS.length);
      const admin = await perms("Admin");
      // Setelah 012 role Admin hasil backfill = template DEFAULT_ROLES (termasuk category.read & report.orders.view).
      const adminTemplate = DEFAULT_ROLES.find((r) => r.name === "Admin")?.permissions;
      assert.ok(Array.isArray(adminTemplate));
      assert.deepEqual([...admin].sort(), [...adminTemplate].sort());
      assert.ok(admin.includes("category.read"));
      assert.ok(admin.includes("report.orders.view"));
      assert.ok(!admin.includes("category.create"));
      assert.ok(!admin.includes("role.manage"));
      assert.ok((await perms("Staff")).includes("order.create"));

      const { rows: defaults } = await c.query("SELECT bool_and(is_default) AS all_default, count(*)::int AS n FROM roles");
      assert.deepEqual(defaults[0], { all_default: true, n: 3 });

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

      // Idempoten pada data nyata: perubahan setelah migrasi (tautan ADMIN → Staff, rename brand) tidak ditimpa
      // bila 006–008 dijalankan ulang.
      await c.query(
        `UPDATE user_brand_roles SET role_id = (SELECT id FROM roles WHERE brand_id = $1 AND name = 'Staff')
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
      assert.deepEqual(staff, [{ name: "Staff" }]);
      assert.equal((await defaultBrand(c)).name, "Toko X Baru");
      assert.equal(await count(c, "brands"), 1);
    });
  });

  it("tanpa shop_settings: brand default bernama \"Albana Clodi\"", async () => {
    await migrateTestDb();
    await withClient(async (c) => assert.equal((await defaultBrand(c)).name, "Albana Clodi"));
  });
});
