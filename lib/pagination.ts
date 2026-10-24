// Logika murni pagination yang dipakai bersama oleh tabel daftar (server- maupun client-side).

export const PAGE_SIZE_OPTIONS = [5, 10, 15, 20, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 20;

/** Maksimum item (nomor + elipsis) yang ditampilkan di deret tombol halaman. */
const MAX_PAGE_ITEMS = 7;

export type PageItem = number | "start-ellipsis" | "end-ellipsis";

/** Nilai tersimpan/masukan → ukuran halaman valid; di luar opsi → default. */
export function normalizePageSize(value: unknown): PageSize {
  const n = typeof value === "string" ? Number(value) : value;
  return (PAGE_SIZE_OPTIONS as readonly unknown[]).includes(n) ? (n as PageSize) : DEFAULT_PAGE_SIZE;
}

/** Jumlah halaman; minimal 1 (agar total 0 tetap punya "halaman 1"). */
export function getTotalPages(totalItems: number, pageSize: number): number {
  if (!Number.isFinite(totalItems) || totalItems <= 0) return 1;
  if (!Number.isFinite(pageSize) || pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(totalItems / pageSize));
}

/** Membatasi halaman ke rentang 1..totalPages (bilangan bulat). */
export function clampPage(page: number, totalPages: number): number {
  const max = Math.max(1, Math.floor(Number.isFinite(totalPages) ? totalPages : 1));
  const p = Number.isFinite(page) ? Math.floor(page) : 1;
  return Math.min(Math.max(1, p), max);
}

/** Rentang item 1-based inklusif untuk teks "Menampilkan {start}–{end} dari {total}". */
export function getPageRange(
  page: number,
  pageSize: number,
  totalItems: number,
): { start: number; end: number } {
  if (!Number.isFinite(totalItems) || totalItems <= 0) return { start: 0, end: 0 };
  const current = clampPage(page, getTotalPages(totalItems, pageSize));
  const start = (current - 1) * pageSize + 1;
  const end = Math.min(current * pageSize, totalItems);
  return { start, end };
}

/** Deret tombol halaman dengan elipsis, maks 7 item, halaman aktif selalu tampil. */
export function getPageNumbers(currentPage: number, totalPages: number): PageItem[] {
  const total = Math.max(1, Math.floor(Number.isFinite(totalPages) ? totalPages : 1));
  const current = clampPage(currentPage, total);

  if (total <= MAX_PAGE_ITEMS) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, "end-ellipsis", total];
  }
  if (current >= total - 3) {
    return [1, "start-ellipsis", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "start-ellipsis", current - 1, current, current + 1, "end-ellipsis", total];
}

/** Potongan item untuk pagination client-side (halaman di luar rentang di-clamp). */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): T[] {
  if (items.length === 0) return [];
  const current = clampPage(page, getTotalPages(items.length, pageSize));
  const start = (current - 1) * pageSize;
  return items.slice(start, start + pageSize);
}
