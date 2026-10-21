// Helper DB untuk test: memakai database terpisah (TEST_DATABASE_URL, default albana_test) dan TIDAK PERNAH
// menyentuh database lain — reset hanya diizinkan bila nama DB berakhiran `_test`.
import { existsSync } from "node:fs";
import pg from "pg";
import { applyPending } from "../../scripts/lib/migrator.mjs";

// Muat .env.local/.env (tidak menimpa variabel yang sudah di-set) agar TEST_DATABASE_URL berkredensial terbaca.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://localhost:5432/albana_test";

function dbName(url: string) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

let ensured = false;

/** Buat database test bila belum ada (lewat koneksi ke database `postgres` pada server yang sama). */
async function ensureDatabase() {
  if (ensured) return;
  const name = dbName(TEST_DB_URL);
  if (!name.endsWith("_test")) {
    throw new Error(`Nama database test harus berakhiran _test (dapat: ${name})`);
  }
  const admin = new URL(TEST_DB_URL);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (!rowCount) await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
  } finally {
    await client.end();
  }
  ensured = true;
}

export async function withClient<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  await ensureDatabase();
  const client = new pg.Client({ connectionString: TEST_DB_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function resetDatabase(): Promise<void> {
  const name = dbName(TEST_DB_URL);
  if (!name.endsWith("_test")) {
    throw new Error(`resetDatabase ditolak: ${name} bukan database test (harus berakhiran _test)`);
  }
  await withClient(async (c) => {
    await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  });
}

/** Reset lalu jalankan semua prisma/sql/*.sql ke database test. */
export async function migrateTestDb(): Promise<void> {
  await resetDatabase();
  await withClient((c) => applyPending(c, { appliedBy: "test" }));
}
