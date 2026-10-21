#!/usr/bin/env tsx
// Menjalankan SEMUA file SQL di prisma/sql/*.sql (urut nama file) yang belum pernah berjalan ke DATABASE_POOL_URL, dan
// mencatatnya di tabel `sql_migrations` (nama file, checksum, durasi, pelaksana). Dipanggil manual oleh developer/DBA.
//
//   npm run db:migrate                         # tampilkan status → konfirmasi "ya" → jalankan file yang belum berjalan
//   npm run db:migrate -- --yes                # tanpa konfirmasi interaktif (CI/terminal non-interaktif)
//   npm run db:migrate -- --dry-run            # status + validasi DROP, tanpa menulis apa pun ke DB
//   npm run db:migrate:status                  # hanya status: sudah berjalan / belum / ditunda / berubah
//   npm run db:migrate -- --baseline 005_penyesuaian.sql
//                                              # DB lama (tabel sudah dibuat manual/Prisma): tandai file aktif s.d. file
//                                              # tsb sebagai sudah berjalan TANPA mengeksekusi
//
// Aturan: file yang memuat DROP ditolak (run dibatalkan sebelum eksekusi) kecuali statement-nya diberi komentar
// `-- allow-drop: <alasan>` tepat di baris atasnya; file yang seluruhnya di-comment (ditunda) dilewati & tidak dicatat.
// File yang sudah berjalan tidak pernah dijalankan ulang; bila isinya berubah hanya diberi peringatan (buat file SQL
// baru untuk perubahan). Tiap file berjalan dalam satu transaksi (DDL PostgreSQL transaksional): bila gagal, seluruh
// file di-ROLLBACK dan tidak dicatat — perbaiki lalu ulangi.
import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { createInterface } from "node:readline/promises";
import pg from "pg";
import {
  applyPending,
  assertNoDrops,
  baseline,
  type MigrationFile,
  migrationStatus,
  pendingOf,
  TABLE,
} from "./lib/migrator.mjs";
import { describeTarget } from "./lib/sql-guard.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const statusOnly = flag("--status");
const dryRun = flag("--dry-run");
const assumeYes = flag("--yes");
const baselineTo = option("--baseline");

const utc = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");

function label(f: MigrationFile) {
  if (f.applied) {
    const changed = f.applied.checksum !== f.checksum ? "  ⚠ isi file berubah setelah berjalan" : "";
    return `${f.applied.status === "BASELINE" ? "BASELINE" : "SUDAH"}   ${utc(f.applied.applied_at)} UTC oleh ${f.applied.applied_by}${changed}`;
  }
  return f.active ? "BELUM" : "DITUNDA  (seluruh isi di-comment, dilewati)";
}

function printStatus(files: MigrationFile[], target: string) {
  console.log(`Target : ${target}`);
  console.log(`Folder : prisma/sql (${files.length} file)\n`);
  const width = Math.max(0, ...files.map((f) => f.name.length));
  for (const f of files) console.log(`  ${f.name.padEnd(width)}  ${label(f)}`);
  const pending = pendingOf(files);
  console.log(
    `\nSudah: ${files.filter((f) => f.applied).length} · Belum: ${pending.length} · Ditunda: ${files.filter((f) => !f.applied && !f.active).length}`,
  );
  return pending;
}

async function confirm(question: string) {
  if (assumeYes) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\n${question} Ketik 'ya' untuk lanjut: `);
  rl.close();
  return answer.trim().toLowerCase() === "ya";
}

async function main() {
  const url = process.env.DATABASE_POOL_URL ?? "";
  if (!/^postgres(ql)?:\/\//.test(url)) {
    console.error("✖ DATABASE_POOL_URL harus PostgreSQL (postgresql://…).");
    process.exit(1);
  }
  const target = describeTarget(url);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const files = await migrationStatus(client);
    const missing = (await client
      .query("SELECT to_regclass($1) AS r", [`public.${TABLE}`])
      .then((r) => (r.rows[0].r ? client.query(`SELECT filename FROM ${TABLE}`) : { rows: [] }))
    ).rows.filter((a: { filename: string }) => !files.some((f) => f.name === a.filename));
    const pending = printStatus(files, target);
    if (missing.length)
      console.warn(
        `\n⚠ Tercatat berjalan tetapi filenya tidak ada lagi di prisma/sql: ${missing.map((m: { filename: string }) => m.filename).join(", ")}`,
      );
    if (statusOnly) return;

    const user = `${userInfo().username}@${decodeURIComponent(new URL(url).username) || "db"}`;

    // ---- Baseline: tandai file aktif s.d. <file> sebagai sudah berjalan tanpa eksekusi ----
    if (baselineTo) {
      if (!files.some((f) => f.name === baselineTo)) {
        console.error(`✖ File baseline ${baselineTo} tidak ada di prisma/sql.`);
        process.exitCode = 1;
        return;
      }
      const marks = pending.filter((f) => f.name.localeCompare(baselineTo, "en", { numeric: true }) <= 0);
      if (marks.length === 0) return console.log("\nTidak ada file BELUM yang perlu di-baseline.");
      console.log(
        `\nAkan ditandai BASELINE (TIDAK dieksekusi):\n${marks.map((f) => `  - ${f.name}`).join("\n")}`,
      );
      if (dryRun) return console.log("\n✓ Dry run: tidak ada yang ditulis.");
      if (!(await confirm("Pastikan isi file-file di atas memang sudah ada di database ini."))) {
        return console.log("Dibatalkan.");
      }
      const marked = await baseline(client, baselineTo, user);
      return console.log(`✓ ${marked.length} file ditandai BASELINE.`);
    }

    if (pending.length === 0)
      return console.log("\n✓ Database sudah terbaru, tidak ada file yang perlu dijalankan.");

    // ---- Validasi: tolak DROP tanpa izin di file yang akan dijalankan ----
    try {
      assertNoDrops(pending);
    } catch (error) {
      console.error(`\n✖ ${(error as Error).message}`);
      process.exitCode = 1;
      return;
    }
    const lastApplied = files.filter((f) => f.applied).at(-1)?.name;
    const outOfOrder = lastApplied
      ? pending.filter((f) => f.name.localeCompare(lastApplied, "en", { numeric: true }) < 0)
      : [];
    if (outOfOrder.length)
      console.warn(
        `\n⚠ Berjalan tidak berurutan (lebih lama dari ${lastApplied} yang sudah berjalan): ${outOfOrder.map((f) => f.name).join(", ")}`,
      );

    console.log(`\nAkan dijalankan berurutan:\n${pending.map((f) => `  - ${f.name}`).join("\n")}`);
    if (dryRun)
      return console.log("\n✓ Dry run: semua file lolos validasi (DROP tanpa izin: tidak ada). Database tidak diubah.");
    if (!(await confirm("Jalankan file di atas ke database ini?"))) return console.log("Dibatalkan.");

    // ---- Eksekusi ----
    try {
      const done = await applyPending(client, {
        appliedBy: user,
        onApplied: (name, ms) => console.log(`✓ ${name} (${ms} ms)`),
      });
      console.log(`\n✓ ${done.length} file dijalankan & tercatat di ${TABLE}.`);
    } catch (error) {
      console.error(`✖ ${(error as Error).message}`);
      console.error("Eksekusi dihentikan; file yang gagal di-ROLLBACK dan belum tercatat — perbaiki lalu ulangi.");
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}

await main();
