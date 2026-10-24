// Test migrasi 014 (warna branding per brand + tabel singleton app_settings) dan 015 (izin stok, nilai enum Roles
// BRAND_ADMIN/BRAND_USER, user platform admin → role SUPERADMIN). Keduanya idempoten.
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type pg from "pg";
import { applyPending, readMigrationFiles } from "../../scripts/lib/migrator.mjs";
import { DEFAULT_APP_SETTINGS } from "../../server/modules/app-settings/defaults";
import { PERMISSIONS } from "../../server/rbac/catalog";
import { migrateTestDb, resetDatabase, withClient } from "../helpers/db";

const sqlFile = (name: string) => readFileSync(join("prisma/sql", name), "utf8");

async function migrateBefore(c: pg.Client, before: string) {
  const dir = mkdtempSync(join(tmpdir(), "albana-before-"));
  try {
    for (const f of readMigrationFiles().filter((f) => f.name < before)) copyFileSync(join("prisma/sql", f.name), join(dir, f.name));
    await applyPending(c, { dir, appliedBy: "test" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const COLORS = ["primary_light", "secondary_light", "primary_dark", "secondary_dark"] as const;

describe("migrasi 014: branding & app_settings", () => {
  it("brands punya 4 kolom warna (NULL, CHECK hex); app_settings satu baris dengan default tema", async () => {
    await migrateTestDb();
    await withClient(async (c) => {
      const { rows: cols } = await c.query(
        `SELECT column_name, data_type, character_maximum_length, is_nullable FROM information_schema.columns
         WHERE table_name = 'brands' AND column_name = ANY($1) ORDER BY column_name`,
        [COLORS],
      );
      assert.equal(cols.length, 4);
      for (const col of cols) {
        assert.equal(col.data_type, "character varying");
        assert.equal(col.character_maximum_length, 7);
        assert.equal(col.is_nullable, "YES");
      }

      const { rows } = await c.query("SELECT * FROM app_settings");
      assert.equal(rows.length, 1);
      assert.equal(rows[0].id, 1);
      assert.equal(rows[0].app_name, "Stock Management");
      assert.equal(rows[0].logo, null);
      assert.equal(rows[0].primary_light, DEFAULT_APP_SETTINGS.primaryLight);
      assert.equal(rows[0].secondary_light, DEFAULT_APP_SETTINGS.secondaryLight);
      assert.equal(rows[0].primary_dark, DEFAULT_APP_SETTINGS.primaryDark);
      assert.equal(rows[0].secondary_dark, DEFAULT_APP_SETTINGS.secondaryDark);
      assert.ok(rows[0].updated_at instanceof Date);

      // CHECK hex di brands (NULL boleh) dan app_settings; singleton id = 1.
      await c.query("UPDATE brands SET primary_light = '#AbCdEf', secondary_dark = NULL");
      await assert.rejects(c.query("UPDATE brands SET primary_dark = 'red'"), /check/i);
      await assert.rejects(c.query("UPDATE brands SET secondary_light = '#12345'"), /check|too long|value too long/i);
      await assert.rejects(c.query("UPDATE app_settings SET primary_light = '#GGGGGG'"), /check/i);
      await assert.rejects(c.query("INSERT INTO app_settings (id) VALUES (2)"), /check/i);
      await assert.rejects(c.query("INSERT INTO app_settings (id) VALUES (1)"), /duplicate key|app_settings_pkey/);

      // Dijalankan ulang: tanpa error, baris yang sudah diubah tidak ditimpa.
      await c.query("UPDATE app_settings SET app_name = 'Nama Baru', primary_light = '#000000'");
      await c.query(sqlFile("014_branding_and_app_settings.sql"));
      const { rows: after } = await c.query("SELECT app_name, primary_light FROM app_settings");
      assert.deepEqual(after, [{ app_name: "Nama Baru", primary_light: "#000000" }]);
    });
  });
});

describe("migrasi 015: izin stok & enum Roles", () => {
  it("katalog + grant (Brand Admin keduanya, Admin kustom hanya increase, Brand User tidak), enum, SUPERADMIN; idempoten", async () => {
    await resetDatabase();
    await withClient(async (c) => {
      await migrateBefore(c, "015");
      const brand = await c
        .query("INSERT INTO brands (id, name, slug, updated_at) VALUES (gen_random_uuid(), 'Brand S', 'brand-s', now()) RETURNING id")
        .then((r) => r.rows[0].id as string);
      await c.query(
        `INSERT INTO roles (id, brand_id, name, is_default, updated_at) VALUES
           (gen_random_uuid(), $1, 'Brand Admin', true, now()),
           (gen_random_uuid(), $1, 'Brand User', true, now()),
           (gen_random_uuid(), $1, 'Admin', false, now()),
           (gen_random_uuid(), $1, 'Gudang', false, now())`,
        [brand],
      );
      await c.query(`
        INSERT INTO users (id, email, role, is_platform_admin) VALUES
          ('00000000-0000-0000-0000-0000000000a1', 'pa-admin@x.id', 'ADMIN', true),
          ('00000000-0000-0000-0000-0000000000a2', 'pa-null@x.id', NULL, true),
          ('00000000-0000-0000-0000-0000000000a3', 'biasa@x.id', 'ADMIN', false);
      `);

      assert.deepEqual(await applyPending(c, { appliedBy: "test" }), ["015_stock_permissions_and_role_enum.sql"]);

      const { rows: perms } = await c.query(
        "SELECT code, resource, action, description FROM permissions WHERE code LIKE 'product.stock-%' ORDER BY code",
      );
      const expected = PERMISSIONS.filter((p) => p.code.startsWith("product.stock-"))
        .map(({ code, resource, action, description }) => ({ code, resource, action, description }))
        .sort((a, b) => a.code.localeCompare(b.code));
      assert.equal(expected.length, 2);
      assert.deepEqual(perms, expected);

      const stockCodes = (name: string) =>
        c
          .query(
            `SELECT p.code FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
             WHERE r.brand_id = $1 AND r.name = $2 AND p.code LIKE 'product.stock-%' ORDER BY p.code`,
            [brand, name],
          )
          .then((r) => r.rows.map((x) => x.code as string));
      assert.deepEqual(await stockCodes("Brand Admin"), ["product.stock-decrease", "product.stock-increase"]);
      assert.deepEqual(await stockCodes("Admin"), ["product.stock-increase"]);
      assert.deepEqual(await stockCodes("Brand User"), []);
      assert.deepEqual(await stockCodes("Gudang"), []);
      // Brand Admin bawaan brand default (dari 007/013) juga lengkap.
      const { rows: full } = await c.query(
        `SELECT count(*)::int AS n FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
         JOIN brands b ON b.id = r.brand_id WHERE b.slug = 'albana-clodi' AND r.name = 'Brand Admin'`,
      );
      assert.equal(full[0].n, PERMISSIONS.length);

      const { rows: enumRows } = await c.query(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'Roles' ORDER BY e.enumsortorder`,
      );
      assert.deepEqual(enumRows.map((r) => r.enumlabel), ["ADMIN", "SUPERADMIN", "BRAND_ADMIN", "BRAND_USER"]);

      const { rows: users } = await c.query("SELECT email, role FROM users WHERE email LIKE '%@x.id' ORDER BY email");
      assert.deepEqual(users, [
        { email: "biasa@x.id", role: "ADMIN" },
        { email: "pa-admin@x.id", role: "SUPERADMIN" },
        { email: "pa-null@x.id", role: "SUPERADMIN" },
      ]);

      // Dijalankan ulang → tidak ada baris baru.
      const n = async () => (await c.query("SELECT count(*)::int AS n FROM role_permissions")).rows[0].n as number;
      const before = await n();
      await c.query(sqlFile("015_stock_permissions_and_role_enum.sql"));
      assert.equal(await n(), before);
      // Nilai enum baru bisa dipakai setelah file di-commit.
      await c.query("UPDATE users SET role = 'BRAND_USER' WHERE email = 'biasa@x.id'");
    });
  });
});
