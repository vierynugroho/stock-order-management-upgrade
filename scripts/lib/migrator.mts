// Inti runner migrasi SQL (PostgreSQL): membaca prisma/sql/*.sql, membandingkan dengan tabel `sql_migrations`,
// menjalankan file yang belum berjalan. Tanpa efek samping saat di-import (dipakai CLI `scripts/migrate.mts` dan test).
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type pg from "pg";
import { checksum, findDrops, hasStatements, splitStatements } from "./sql-guard.mjs";

export const TABLE = "sql_migrations";
/** Kunci advisory lock agar dua proses migrate tidak berjalan bersamaan. */
const LOCK_KEY = "albana_sql_migrations";
export const LOCK_ERROR = "Proses db:migrate lain sedang berjalan";

export type AppliedRow = {
  filename: string;
  checksum: string;
  status: "APPLIED" | "BASELINE";
  applied_at: Date;
  applied_by: string;
};
export type MigrationFile = {
  name: string;
  sql: string;
  checksum: string;
  active: boolean;
  applied?: AppliedRow;
};

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
  id          SERIAL       PRIMARY KEY,
  filename    VARCHAR(255) NOT NULL,
  checksum    CHAR(64)     NOT NULL,
  status      VARCHAR(20)  NOT NULL,
  duration_ms INT          NULL,
  applied_by  VARCHAR(100) NOT NULL,
  applied_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT uq_sql_migrations_filename UNIQUE (filename),
  CONSTRAINT chk_sql_migrations_status CHECK (status IN ('APPLIED', 'BASELINE')),
  CONSTRAINT chk_sql_migrations_duration_ms CHECK (duration_ms IS NULL OR duration_ms >= 0)
);
COMMENT ON TABLE ${TABLE} IS 'Log file SQL prisma/sql/*.sql yang sudah dijalankan lewat npm run db:migrate.'`;

const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function readMigrationFiles(dir = "prisma/sql"): MigrationFile[] {
  const base = resolve(dir);
  return readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isFile() && /\.sql$/i.test(d.name))
    .map((d) => d.name)
    .sort(byName)
    .map((name) => {
      const sql = readFileSync(join(base, name), "utf8");
      return { name, sql, checksum: checksum(sql), active: hasStatements(sql) };
    });
}

/** Baris sql_migrations (kosong bila tabel belum ada) — tanpa membuat apa pun. */
export async function readApplied(client: pg.Client): Promise<AppliedRow[]> {
  const exists = await client.query("SELECT to_regclass($1) AS r", [`public.${TABLE}`]);
  if (exists.rows[0].r === null) return [];
  const { rows } = await client.query(
    `SELECT filename, checksum, status, applied_at, applied_by FROM ${TABLE} ORDER BY id`,
  );
  return rows;
}

export async function migrationStatus(client: pg.Client, dir?: string): Promise<MigrationFile[]> {
  const applied = await readApplied(client);
  return readMigrationFiles(dir).map((f) => ({
    ...f,
    applied: applied.find((a) => a.filename === f.name),
  }));
}

/** File aktif yang belum tercatat, urut nama. */
export const pendingOf = (files: MigrationFile[]) => files.filter((f) => !f.applied && f.active);

/** Error bila ada file pending yang memuat DROP tanpa `-- allow-drop:`. */
export function assertNoDrops(pending: MigrationFile[]) {
  const rejected = pending
    .map((f) => ({ f, drops: findDrops(f.sql) }))
    .filter((x) => x.drops.length);
  if (!rejected.length) return;
  const detail = rejected
    .map(
      ({ f, drops }) =>
        `${f.name}: memuat ${drops.length} perintah DROP\n` +
        drops.map((d) => `    baris ${d.line}: ${d.text}`).join("\n"),
    )
    .join("\n");
  throw new Error(
    `Ditolak — DROP tanpa izin (tambahkan '-- allow-drop: <alasan>' tepat di atas baris DROP-nya):\n${detail}\nTidak ada yang dijalankan.`,
  );
}

async function withLock<T>(client: pg.Client, fn: () => Promise<T>): Promise<T> {
  const { rows } = await client.query("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [LOCK_KEY]);
  if (!rows[0].locked) throw new Error(LOCK_ERROR);
  try {
    return await fn();
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_KEY]).catch(() => {});
  }
}

/**
 * Jalankan semua file pending berurutan; tiap file dalam satu transaksi bersama INSERT ke sql_migrations.
 * Gagal → ROLLBACK file itu & berhenti (error dilempar; file sebelumnya tetap tercatat). Mengembalikan nama file
 * yang dijalankan. DROP tanpa izin ditolak sebelum eksekusi apa pun.
 * `onApplied` dipanggil setelah tiap file sukses (untuk output CLI).
 */
export async function applyPending(
  client: pg.Client,
  opts: { dir?: string; appliedBy: string; onApplied?: (name: string, ms: number) => void },
): Promise<string[]> {
  assertNoDrops(pendingOf(await migrationStatus(client, opts.dir)));
  return withLock(client, async () => {
    await client.query(CREATE_TABLE);
    const pending = pendingOf(await migrationStatus(client, opts.dir)); // baca ulang di bawah lock
    assertNoDrops(pending); // daftar bisa berubah sejak pengecekan pertama
    const done: string[] = [];
    for (const f of pending) {
      const started = Date.now();
      await client.query("BEGIN");
      try {
        for (const st of splitStatements(f.sql)) {
          try {
            await client.query(st.sql);
          } catch (error) {
            const e = error as Error;
            throw new Error(`${f.name} baris ${st.line}: ${e.message}`, { cause: error });
          }
        }
        const ms = Date.now() - started;
        await client.query(
          `INSERT INTO ${TABLE} (filename, checksum, status, duration_ms, applied_by) VALUES ($1, $2, 'APPLIED', $3, $4)`,
          [f.name, f.checksum, ms, opts.appliedBy],
        );
        await client.query("COMMIT");
        done.push(f.name);
        opts.onApplied?.(f.name, ms);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    }
    return done;
  });
}

/** File aktif yang belum tercatat s.d. `upTo` (inklusif) — calon BASELINE. */
export const baselineCandidates = (files: MigrationFile[], upTo: string) =>
  pendingOf(files).filter((f) => byName(f.name, upTo) <= 0);

/** Tandai file aktif yang belum tercatat s.d. `upTo` sebagai BASELINE tanpa mengeksekusi. */
export async function baseline(
  client: pg.Client,
  upTo: string,
  appliedBy: string,
  dir?: string,
): Promise<string[]> {
  const files = readMigrationFiles(dir);
  if (!files.some((f) => f.name === upTo)) throw new Error(`File baseline ${upTo} tidak ada`);
  return withLock(client, async () => {
    await client.query(CREATE_TABLE);
    const marks = baselineCandidates(await migrationStatus(client, dir), upTo);
    await client.query("BEGIN");
    try {
      for (const f of marks)
        await client.query(
          `INSERT INTO ${TABLE} (filename, checksum, status, applied_by) VALUES ($1, $2, 'BASELINE', $3)`,
          [f.name, f.checksum, appliedBy],
        );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
    return marks.map((f) => f.name);
  });
}
