// lib/stock-rules.ts
// Gate UI stok varian yang sudah ada (cermin server/http/validateStock.ts): naik butuh product.stock-increase, turun
// butuh product.stock-decrease. Varian baru (belum punya stok awal di DB) bebas. Hanya UX; server tetap menegakkan.
import type { PermissionCode } from "@/server/rbac/catalog";

export const STOCK_INCREASE: PermissionCode = "product.stock-increase";
export const STOCK_DECREASE: PermissionCode = "product.stock-decrease";

export interface StockEditRule {
  /** Input stok read-only (tanpa kedua izin). */
  locked: boolean;
  min: number;
  max: number | undefined;
  /** Keterangan di bawah input; null = tanpa batas. */
  hint: string | null;
}

/** `originalStock` = stok varian di DB; undefined = varian baru. */
export function stockEditRule(originalStock: number | undefined, can: (code: string) => boolean): StockEditRule {
  if (originalStock === undefined) return { locked: false, min: 0, max: undefined, hint: null };
  const inc = can(STOCK_INCREASE);
  const dec = can(STOCK_DECREASE);
  if (inc && dec) return { locked: false, min: 0, max: undefined, hint: null };
  if (inc) return { locked: false, min: originalStock, max: undefined, hint: "Stok hanya bisa ditambah" };
  if (dec) return { locked: false, min: 0, max: originalStock, hint: "Stok hanya bisa dikurangi" };
  return { locked: true, min: originalStock, max: originalStock, hint: "Role Anda tidak boleh mengubah stok varian ini" };
}

/** Pesan validasi untuk nilai stok baru; null = boleh. */
export function stockChangeError(value: number, originalStock: number | undefined, can: (code: string) => boolean): string | null {
  if (originalStock === undefined) return null;
  if (!Number.isFinite(value)) return "Stok wajib diisi angka";
  if (value > originalStock && !can(STOCK_INCREASE)) return "Role Anda tidak boleh menambah stok";
  if (value < originalStock && !can(STOCK_DECREASE)) return "Role Anda tidak boleh mengurangi stok";
  return null;
}

/** Stok awal varian tersimpan (id → stok) dari data edit; varian tanpa id (baru) dilewati. */
export function originalStocksOf(variants: readonly { id?: string; stock: number }[] | undefined): Map<string, number> {
  const map = new Map<string, number>();
  for (const v of variants ?? []) {
    if (v.id) map.set(v.id, Number(v.stock));
  }
  return map;
}

/**
 * Pelanggaran aturan stok per indeks varian. Dicek saat submit karena validasi `register` diabaikan RHF bila memakai
 * resolver (zodResolver).
 */
export function stockViolations(
  variants: readonly { id?: string; stock: number }[],
  originalStocks: ReadonlyMap<string, number>,
  can: (code: string) => boolean
): { index: number; message: string }[] {
  const out: { index: number; message: string }[] = [];
  variants.forEach((v, index) => {
    const message = stockChangeError(Number(v.stock), v.id ? originalStocks.get(v.id) : undefined, can);
    if (message) out.push({ index, message });
  });
  return out;
}
