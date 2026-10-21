// Pemindai SQL bersama untuk `db:migrate` (PostgreSQL): aturan tolak DROP (kecuali ada `-- allow-drop: <alasan>`),
// deteksi file kosong/ditunda, dan pemecah statement (dijalankan satu per satu agar baris yang gagal bisa dilaporkan).
import { createHash } from "node:crypto";

/** Awal blok dollar-quoted di posisi i (`$$` atau `$tag$`), atau null. Tag tidak boleh diawali angka (`$1` bukan tag). */
function dollarTagAt(sql: string, i: number) {
  if (sql[i] !== "$" || /[\w$]/.test(sql[i - 1] ?? "")) return null;
  return /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64))?.[0] ?? null;
}

/**
 * Salinan SQL yang hanya berisi kode: komentar (`--`, `/* *\/` bersarang), string ('…' dengan '' sebagai escape;
 * E'…' juga dengan `\`), dan identifier "…" diganti spasi. Panjang & baris dipertahankan agar nomor baris tetap
 * akurat. Isi blok dollar-quoted (`$$…$$`, `$tag$…$tag$`) ikut dikosongkan, kecuali `keepDollar` (untuk pemindaian
 * DROP): isi blok dipertahankan, termasuk string di dalamnya (SQL dinamis `EXECUTE '… DROP …'` / `format('…')`),
 * sedangkan komentar di dalam blok tetap dikosongkan. String di luar blok dollar tetap dikosongkan.
 */
export function codeOnly(sql: string, keepDollar = false) {
  const out = sql.split("");
  const blank = (from: number, to: number) => {
    for (let k = from; k < Math.min(to, out.length); k++) if (out[k] !== "\n") out[k] = " ";
  };
  let dollar: string | null = null; // tag blok dollar yang sedang terbuka (hanya dipakai bila keepDollar)
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      blank(i, stop);
      i = stop;
    } else if (ch === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;
      while (j < sql.length && depth) {
        if (sql[j] === "/" && sql[j + 1] === "*") (depth++, (j += 2));
        else if (sql[j] === "*" && sql[j + 1] === "/") (depth--, (j += 2));
        else j++;
      }
      blank(i, j);
      i = j;
    } else if (ch === "'" || ch === '"') {
      const backslash = ch === "'" && /[eE]/.test(sql[i - 1] ?? "") && !/[\w$]/.test(sql[i - 2] ?? "");
      let j = i + 1;
      while (j < sql.length) {
        if (backslash && sql[j] === "\\") j += 2;
        else if (sql[j] === ch && sql[j + 1] === ch) j += 2;
        else if (sql[j] === ch) break;
        else j++;
      }
      // Di dalam blok dollar (keepDollar) string adalah SQL dinamis: dipertahankan agar DROP-nya terdeteksi.
      if (!dollar) blank(i, j + 1);
      i = j + 1;
    } else if (ch === "$") {
      const tag = dollarTagAt(sql, i);
      if (!tag) {
        i++;
        continue;
      }
      if (keepDollar) {
        if (!dollar) dollar = tag;
        else if (tag === dollar) dollar = null;
        i += tag.length;
        continue;
      }
      const end = sql.indexOf(tag, i + tag.length);
      const stop = end === -1 ? sql.length : end + tag.length;
      blank(i, stop);
      i = stop;
    } else i++;
  }
  return out.join("");
}

const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;

/** Rentang tiap statement (pecah di `;` level atas) pada teks asli. */
function statementRanges(sql: string) {
  const code = codeOnly(sql);
  const ranges: { start: number; end: number }[] = [];
  let start = 0;
  const push = (end: number) => {
    if (code.slice(start, end).trim()) ranges.push({ start, end });
  };
  for (let i = code.indexOf(";"); i !== -1; i = code.indexOf(";", i + 1)) {
    push(i);
    start = i + 1;
  }
  push(sql.length);
  return ranges;
}

/**
 * Semua kemunculan kata DROP di kode (bukan komentar; string hanya bila berada di dalam blok dollar, yaitu SQL
 * dinamis `EXECUTE`) beserta nomor barisnya, kecuali yang baris tepat di atas BARIS DROP-nya
 * `-- allow-drop: <alasan>` (alasan wajib diisi). Aturan yang sama berlaku di level atas maupun di dalam blok `DO`.
 */
export function findDrops(sql: string) {
  const code = codeOnly(sql, true);
  const lines = sql.split("\n");
  const found: { line: number; text: string }[] = [];
  for (const match of code.matchAll(/\bDROP\b/gi)) {
    const line = lineOf(sql, match.index);
    if (/^\s*--\s*allow-drop:\s*\S/i.test(lines[line - 2] ?? "")) continue;
    found.push({ line, text: lines[line - 1].trim() });
  }
  return found;
}

export const hasStatements = (sql: string) => codeOnly(sql).replace(/[\s;]/g, "").length > 0;

/** Pecah file menjadi statement di setiap `;` level atas, beserta baris awalnya. `;` di dalam blok `$$ … $$` tidak memecah. */
export function splitStatements(sql: string) {
  return statementRanges(sql).map(({ start, end }) => {
    const text = sql.slice(start, end);
    const lead = text.length - text.trimStart().length;
    return { sql: text.trim(), line: lineOf(sql, start + lead) };
  });
}

export function describeTarget(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || 5432}/${u.pathname.replace(/^\//, "")} (user ${decodeURIComponent(u.username) || "-"})`;
  } catch {
    return "(URL database tidak dapat dibaca)";
  }
}

export const checksum = (sql: string) => createHash("sha256").update(sql).digest("hex");
