import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import pg from "pg";
import { applyPending, baseline, migrationStatus } from "../../scripts/lib/migrator.mjs";
import { resetDatabase, TEST_DB_URL, withClient } from "../helpers/db";

let dir: string;
const write = (name: string, sql: string) => writeFileSync(join(dir, name), sql);
const tableExists = (c: pg.Client, t: string) =>
  c.query("SELECT to_regclass($1) AS r", [`public.${t}`]).then((r) => r.rows[0].r !== null);

describe("migrator", () => {
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "albana-sql-"));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));
  beforeEach(async () => {
    for (const f of (await import("node:fs")).readdirSync(dir)) rmSync(join(dir, f));
    await resetDatabase();
    write("001_a.sql", "CREATE TABLE a (id int);");
    write("002_b.sql", "CREATE TABLE b (id int);");
  });

  it("menjalankan file berurutan, lalu idempoten", () =>
    withClient(async (c) => {
      assert.deepEqual(await applyPending(c, { dir, appliedBy: "test" }), ["001_a.sql", "002_b.sql"]);
      assert.deepEqual(await applyPending(c, { dir, appliedBy: "test" }), []);
      assert.ok(await tableExists(c, "a"));
      const { rows } = await c.query("SELECT filename, status FROM sql_migrations ORDER BY id");
      assert.deepEqual(rows, [
        { filename: "001_a.sql", status: "APPLIED" },
        { filename: "002_b.sql", status: "APPLIED" },
      ]);
    }));

  it("file yang diubah setelah berjalan: checksum beda, tidak dijalankan ulang", () =>
    withClient(async (c) => {
      await applyPending(c, { dir, appliedBy: "test" });
      write("001_a.sql", "CREATE TABLE a (id int, x int);");
      const status = await migrationStatus(c, dir);
      const a = status.find((f) => f.name === "001_a.sql")!;
      assert.notEqual(a.applied?.checksum, a.checksum);
      assert.deepEqual(await applyPending(c, { dir, appliedBy: "test" }), []);
    }));

  it("gagal di tengah file: rollback, tidak tercatat", () =>
    withClient(async (c) => {
      await applyPending(c, { dir, appliedBy: "test" });
      write("003_bad.sql", "CREATE TABLE c (id int); SELECT 1/0;");
      await assert.rejects(applyPending(c, { dir, appliedBy: "test" }), /division by zero/);
      assert.equal(await tableExists(c, "c"), false);
      const { rowCount } = await c.query("SELECT 1 FROM sql_migrations WHERE filename = '003_bad.sql'");
      assert.equal(rowCount, 0);
    }));

  it("DROP tanpa izin: ditolak sebelum eksekusi apa pun", () =>
    withClient(async (c) => {
      write("003_drop.sql", "DROP TABLE a;");
      await assert.rejects(applyPending(c, { dir, appliedBy: "test" }), /DROP/);
      assert.equal(await tableExists(c, "a"), false, "001 tidak boleh ikut berjalan");
      assert.equal(await tableExists(c, "sql_migrations"), false);
    }));

  it("DROP dengan -- allow-drop: diizinkan", () =>
    withClient(async (c) => {
      write("003_drop.sql", "-- allow-drop: tabel a diganti\nDROP TABLE a;");
      assert.deepEqual(await applyPending(c, { dir, appliedBy: "test" }), [
        "001_a.sql",
        "002_b.sql",
        "003_drop.sql",
      ]);
      assert.equal(await tableExists(c, "a"), false);
    }));

  it("file yang seluruhnya di-comment dilewati (ditunda)", () =>
    withClient(async (c) => {
      write("003_later.sql", "-- CREATE TABLE z (id int);");
      assert.deepEqual(await applyPending(c, { dir, appliedBy: "test" }), ["001_a.sql", "002_b.sql"]);
      const s = await migrationStatus(c, dir);
      assert.equal(s.find((f) => f.name === "003_later.sql")?.active, false);
    }));

  it("baseline mencatat BASELINE tanpa membuat tabel", () =>
    withClient(async (c) => {
      assert.deepEqual(await baseline(c, "002_b.sql", "test", dir), ["001_a.sql", "002_b.sql"]);
      const { rows } = await c.query("SELECT status FROM sql_migrations");
      assert.deepEqual(rows.map((r) => r.status), ["BASELINE", "BASELINE"]);
      assert.equal(await tableExists(c, "a"), false);
    }));

  it("lock: ditolak bila proses lain memegang advisory lock", async () => {
    const holder = new pg.Client({ connectionString: TEST_DB_URL });
    await holder.connect();
    try {
      await holder.query("SELECT pg_advisory_lock(hashtext('albana_sql_migrations'))");
      await withClient(async (c) => {
        await assert.rejects(
          applyPending(c, { dir, appliedBy: "test" }),
          /Proses db:migrate lain sedang berjalan/,
        );
      });
    } finally {
      await holder.query("SELECT pg_advisory_unlock(hashtext('albana_sql_migrations'))");
      await holder.end();
    }
    await withClient(async (c) => {
      assert.deepEqual(await applyPending(c, { dir, appliedBy: "test" }), ["001_a.sql", "002_b.sql"]);
    });
  });
});
