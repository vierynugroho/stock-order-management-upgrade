// Helper DB untuk test: memakai database terpisah (TEST_DATABASE_URL, default albana_test) dan TIDAK PERNAH
// menyentuh database lain — reset/create hanya diizinkan bila nama DB berakhiran `_test` dan server-nya lokal
// (localhost / 127.0.0.1 / ::1 / socket), kecuali ALLOW_REMOTE_TEST_DB=1.
import { existsSync } from "node:fs";
import pg from "pg";
import { parse } from "pg-connection-string";
import { applyPending } from "../../scripts/lib/migrator.mjs";

// Muat .env.local/.env (tidak menimpa variabel yang sudah di-set) agar TEST_DATABASE_URL berkredensial terbaca.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
// Test tidak boleh menyentuh storage sungguhan (mis. bucket R2 produksi dari .env): paksa driver local dan buang
// kredensial S3. Test yang butuh direktori khusus menyetel STORAGE_LOCAL_DIR sendiri.
process.env.STORAGE_DRIVER = "local";
for (const key of Object.keys(process.env)) if (key.startsWith("S3_")) delete process.env[key];

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://localhost:5432/albana_test";

function dbName(url: string) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Host tujuan, dibaca dengan parser yang sama dengan pg.Client (pg-connection-string: `?host=` didahulukan atas
 * hostname); bila kosong, PGHOST lalu localhost seperti libpq.
 */
function dbHost(url: string, env: Record<string, string | undefined>) {
  return parse(url).host || env.PGHOST || "localhost";
}

/** Tolak URL yang bukan database test lokal. Murni (tanpa koneksi) agar bisa dites. */
export function assertTestDbUrl(url: string, env: Record<string, string | undefined> = process.env) {
  const name = dbName(url);
  if (!name.endsWith("_test")) {
    throw new Error(`Database test ditolak: nama harus berakhiran _test (dapat: ${name})`);
  }
  const host = dbHost(url, env);
  if (!LOCAL_HOSTS.has(host) && !host.startsWith("/") && env.ALLOW_REMOTE_TEST_DB !== "1") {
    throw new Error(
      `Database test ditolak: host ${host} bukan lokal (localhost/127.0.0.1/::1/socket). ` +
        "Set ALLOW_REMOTE_TEST_DB=1 bila memang sengaja memakai server remote.",
    );
  }
}

let ensured = false;

/** Buat database test bila belum ada (lewat koneksi ke database `postgres` pada server yang sama). */
async function ensureDatabase() {
  if (ensured) return;
  assertTestDbUrl(TEST_DB_URL);
  const name = dbName(TEST_DB_URL);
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
  assertTestDbUrl(TEST_DB_URL);
  await withClient(async (c) => {
    await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  });
}

/** Reset lalu jalankan semua prisma/sql/*.sql ke database test. */
export async function migrateTestDb(): Promise<void> {
  await resetDatabase();
  await withClient((c) => applyPending(c, { appliedBy: "test" }));
}
