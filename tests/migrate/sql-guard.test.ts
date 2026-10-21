import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checksum,
  describeTarget,
  findDrops,
  hasStatements,
  splitStatements,
} from "../../scripts/lib/sql-guard.mjs";

describe("splitStatements", () => {
  it("memecah per ; level atas", () => {
    const r = splitStatements("SELECT 1;\nSELECT 2;");
    assert.deepEqual(r, [
      { sql: "SELECT 1", line: 1 },
      { sql: "SELECT 2", line: 2 },
    ]);
  });
  it("tidak memecah ; di dalam string, komentar, dan identifier", () => {
    assert.equal(splitStatements("SELECT 'a;b';").length, 1);
    assert.equal(splitStatements("SELECT 1 -- x;\n;").length, 1);
    assert.equal(splitStatements("SELECT /* ; */ 1;").length, 1);
    assert.equal(splitStatements('SELECT "a;b" FROM t;').length, 1);
  });
  it("tidak memecah di dalam blok dollar-quoted", () => {
    assert.equal(splitStatements("DO $$ BEGIN PERFORM 1; PERFORM 2; END $$;").length, 1);
    const r = splitStatements("DO $fn$ BEGIN PERFORM 1; END $fn$;\nSELECT 2;");
    assert.equal(r.length, 2);
    assert.equal(r[1].line, 2);
  });
  it("mengabaikan sisa yang hanya komentar", () => {
    assert.equal(splitStatements("SELECT 1;\n-- penutup").length, 1);
  });
  it("nomor baris menunjuk awal statement", () => {
    const r = splitStatements("SELECT 1;\n\n\nSELECT 2;");
    assert.equal(r[1].line, 4);
  });
});

describe("findDrops", () => {
  it("menemukan DROP", () => {
    assert.equal(findDrops("DROP INDEX x;").length, 1);
    assert.equal(findDrops("ALTER TABLE t DROP COLUMN c;").length, 1);
  });
  it("mengizinkan DROP dengan -- allow-drop: tepat di atasnya", () => {
    assert.equal(findDrops("-- allow-drop: unik per brand\nDROP INDEX IF EXISTS x;").length, 0);
  });
  it("allow-drop hanya berlaku untuk statement tepat di bawahnya", () => {
    const d = findDrops("-- allow-drop: ok\nDROP INDEX a;\nDROP INDEX b;");
    assert.equal(d.length, 1);
    assert.equal(d[0].line, 3);
  });
  it("allow-drop tanpa alasan tidak berlaku", () => {
    assert.equal(findDrops("-- allow-drop:\nDROP INDEX x;").length, 1);
  });
  it("mengabaikan DROP di string dan komentar", () => {
    assert.equal(findDrops("SELECT 'drop table';").length, 0);
    assert.equal(findDrops("-- DROP TABLE x\nSELECT 1;").length, 0);
  });
  it("tetap menemukan DROP di dalam blok DO $$", () => {
    assert.equal(findDrops("DO $$ BEGIN DROP TABLE x; END $$;").length, 1);
  });
  it("menemukan DROP di SQL dinamis (string di dalam blok DO): EXECUTE '…' dan format('…')", () => {
    const d = findDrops("DO $$\nBEGIN\n    EXECUTE 'ALTER TABLE t DROP CONSTRAINT c';\nEND $$;");
    assert.deepEqual(d, [{ line: 3, text: "EXECUTE 'ALTER TABLE t DROP CONSTRAINT c';" }]);
    assert.equal(findDrops("DO $fn$ BEGIN EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', 'a', 'b'); END $fn$;").length, 1);
  });
  it("allow-drop tepat di atas baris DROP di dalam blok DO berlaku (juga untuk SQL dinamis)", () => {
    const sql = "DO $$\nBEGIN\n    -- allow-drop: FK lama\n    EXECUTE 'ALTER TABLE t DROP CONSTRAINT c';\nEND $$;";
    assert.equal(findDrops(sql).length, 0);
  });
  it("allow-drop di atas DO tidak mengizinkan DROP di baris lain di dalam blok", () => {
    const sql = "-- allow-drop: alasan\nDO $$\nBEGIN\n    EXECUTE 'ALTER TABLE t DROP CONSTRAINT c';\nEND $$;";
    assert.equal(findDrops(sql).length, 1);
  });
  it("DROP di dalam komentar di blok DO tetap diabaikan", () => {
    assert.equal(findDrops("DO $$ BEGIN -- DROP TABLE x\n PERFORM 1; END $$;").length, 0);
  });
});

describe("util", () => {
  it("hasStatements false untuk file yang seluruhnya komentar", () => {
    assert.equal(hasStatements("-- semua\n-- di-comment"), false);
    assert.equal(hasStatements("-- c\nSELECT 1;"), true);
  });
  it("checksum SHA-256 hex", () => {
    assert.match(checksum("a"), /^[0-9a-f]{64}$/);
  });
  it("describeTarget tanpa password", () => {
    const t = describeTarget("postgresql://u:rahasia@db.example:5433/app");
    assert.ok(t.includes("db.example:5433/app"));
    assert.ok(!t.includes("rahasia"));
  });
});
