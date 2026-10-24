// Helper bersama untuk endpoint daftar (products, customers, orders): paging yang dibatasi,
// rentang tanggal createdAt dari filter periode, dan urutan stabil untuk skip/take.

/** Batas atas `limit` untuk endpoint daftar; nilai lebih besar di-clamp ke sini. */
export const MAX_LIST_LIMIT = 100;

export function parseListPaging(rawPage: unknown, rawLimit: unknown, defaultLimit = 10) {
  const pageNum = Math.floor(Number(rawPage));
  const limitNum = Math.floor(Number(rawLimit));
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;
  const limit = Number.isFinite(limitNum) && limitNum > 0 ? Math.min(limitNum, MAX_LIST_LIMIT) : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

export type PeriodFilter = {
  startDate?: Date | string;
  endDate?: Date | string;
  month?: string;
  year?: string | number;
  week?: string;
};

/** "YYYY-MM-DD" dari Date (hasil z.coerce.date, UTC tengah malam) atau string. */
function dateOnly(value: Date | string): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const s = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/**
 * Rentang createdAt dari filter periode (semantik sama dengan export: startDate/endDate per hari,
 * month [+year], year saja, atau minggu ke-N [+year]). Tanpa filter → undefined.
 */
export function buildCreatedAtRange(f: PeriodFilter): { gte?: Date; lte?: Date; lt?: Date } | undefined {
  const range: { gte?: Date; lte?: Date; lt?: Date } = {};
  const yearNumber = f.year ? Number.parseInt(String(f.year), 10) : new Date().getFullYear();

  const start = f.startDate ? dateOnly(f.startDate) : null;
  const end = f.endDate ? dateOnly(f.endDate) : null;
  if (start) range.gte = new Date(`${start}T00:00:00`);
  if (end) range.lte = new Date(`${end}T23:59:59.999`);

  if (f.month) {
    const monthNumber = Number.parseInt(f.month, 10);
    range.gte = new Date(yearNumber, monthNumber - 1, 1);
    range.lte = new Date(yearNumber, monthNumber, 0, 23, 59, 59, 999);
  }

  if (f.year && !f.month && !f.week) {
    range.gte = new Date(yearNumber, 0, 1);
    delete range.lte;
    range.lt = new Date(yearNumber + 1, 0, 1);
  }

  if (f.week) {
    const weekNumber = Number.parseInt(f.week, 10);
    const weekStart = new Date(yearNumber, 0, 1);
    weekStart.setDate(weekStart.getDate() + (weekNumber - 1) * 7);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);
    range.gte = weekStart;
    range.lte = weekEnd;
  }

  return Object.keys(range).length > 0 ? range : undefined;
}

/** orderBy dengan tie-breaker id agar skip/take stabil walau createdAt sama (mis. hasil import). */
export function stableOrderBy(
  sort: string | undefined,
  order: string | undefined,
  allowed: readonly string[],
): Array<Record<string, "asc" | "desc">> {
  const dir: "asc" | "desc" = order === "asc" ? "asc" : "desc";
  const field = sort && allowed.includes(sort) ? sort : "createdAt";
  const primaryDir = sort && allowed.includes(sort) ? dir : "desc";
  return [{ [field]: primaryDir }, { id: primaryDir }];
}
