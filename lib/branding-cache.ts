// lib/branding-cache.ts
// Cache branding terakhir di localStorage untuk first paint (mengurangi kedipan palet bawaan sebelum
// /app-settings/public atau /auth/current dimuat). Dua scope: "public" (branding global, dipakai tanpa token: login,
// select-brand, setelah logout) dan "session" (branding efektif sesi ber-token). Cache hanya kenyamanan per-viewer:
// selalu dibungkus try/catch, dan sumber kebenaran tetap respons API (BrandThemeProvider menimpanya).
import { brandingCss } from "@/lib/branding";
import type { Branding } from "@/types/api";

export const BRANDING_CACHE_KEYS = { public: "branding:public", session: "branding:session" } as const;
export type BrandingCacheScope = keyof typeof BRANDING_CACHE_KEYS;

export interface BrandingCacheEntry {
  css: string;
  appName: string;
  logo: string | null;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const cacheEntryFor = (b: Branding): BrandingCacheEntry => ({ css: brandingCss(b), appName: b.appName, logo: b.logo });

export function writeBrandingCache(storage: StorageLike | null | undefined, scope: BrandingCacheScope, b: Branding): void {
  try {
    storage?.setItem(BRANDING_CACHE_KEYS[scope], JSON.stringify(cacheEntryFor(b)));
  } catch {
    // storage penuh / diblokir: abaikan.
  }
}

/** Dipanggil saat logout agar tema brand tidak tertinggal di login berikutnya. */
export function clearSessionBrandingCache(storage: StorageLike | null | undefined): void {
  try {
    storage?.removeItem(BRANDING_CACHE_KEYS.session);
  } catch {
    // abaikan
  }
}

/**
 * Bentuk CSS cache yang diterima: persis `html:root{--var:nilai;…}html.dark{--var:nilai;…}` dengan nilai hanya angka,
 * spasi, titik, dan % (keluaran brandingCss; tanpa `#`, `url(`, selector lain). Regex yang sama ditulis ulang di dalam
 * bootBranding karena fungsi itu harus mandiri.
 */
export const isCachedThemeCss = (css: string): boolean =>
  /^html:root\{(--[a-z-]+:[0-9 .%]+;)+\}html\.dark\{(--[a-z-]+:[0-9 .%]+;)+\}$/.test(css);

/**
 * Sumber branding yang boleh dipasang sebagai <style> React (menggantikan style cache first paint):
 * - ber-token: hanya data /auth/current ("pending" selama belum ada → cache sesi tetap berlaku, tanpa kedipan
 *   brand → global → brand);
 * - tanpa token: data public; data current yang masih tersisa di cache diabaikan.
 */
export function brandingSource(s: { hasToken: boolean; hasCurrent: boolean; hasPublic: boolean }): "current" | "public" | "pending" {
  if (s.hasToken) return s.hasCurrent ? "current" : "pending";
  return s.hasPublic ? "public" : "pending";
}

interface BootDoc {
  title: string;
  createElement: (tag: "style") => { id: string; textContent: string | null };
  head: { appendChild: (el: never) => unknown };
}

/**
 * Dijalankan sebagai script inline sebelum paint (lihat `bootBrandingScript`): HARUS mandiri (tanpa import/closure),
 * karena dikirim lewat `toString()`. Tanpa token → cache public; dengan token → cache session (fallback public).
 * CSS hanya diterima bila bentuknya persis keluaran brandingCss (isCachedThemeCss).
 */
export function bootBranding(
  storage: Pick<Storage, "getItem">,
  doc: BootDoc,
  keys: { public: string; session: string }
): void {
  try {
    const hasToken = !!storage.getItem("token");
    const raw = (hasToken ? storage.getItem(keys.session) : null) || storage.getItem(keys.public);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (
      data &&
      typeof data.css === "string" &&
      /^html:root\{(--[a-z-]+:[0-9 .%]+;)+\}html\.dark\{(--[a-z-]+:[0-9 .%]+;)+\}$/.test(data.css)
    ) {
      const el = doc.createElement("style");
      el.id = "brand-theme-cache";
      el.textContent = data.css;
      doc.head.appendChild(el as never);
    }
    if (data && typeof data.appName === "string" && data.appName) doc.title = data.appName;
  } catch {
    // cache rusak / storage diblokir: biarkan palet bawaan.
  }
}

/** Script inline untuk <head> root layout. */
export const bootBrandingScript = `try{(${bootBranding.toString()})(window.localStorage,document,${JSON.stringify(
  BRANDING_CACHE_KEYS
)})}catch(e){}`;
