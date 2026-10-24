// lib/branding.ts
// Logika murni branding (tanpa React): hex → nilai variabel CSS tema, kontras foreground, merge branding efektif,
// validasi input warna & file logo. Dipakai BrandThemeProvider, BrandMark, Settings Global & Settings › General.
import { DEFAULT_APP_SETTINGS } from "@/server/modules/app-settings/defaults";
import type { Branding } from "@/types/api";

export const BRANDING_COLOR_FIELDS = ["primaryLight", "secondaryLight", "primaryDark", "secondaryDark"] as const;
export type BrandingColorField = (typeof BRANDING_COLOR_FIELDS)[number];
export type BrandColors = Record<BrandingColorField, string>;
/** Warna yang bisa dikosongkan: null = pakai default (palet bawaan untuk global, warna global untuk brand). */
export type NullableBrandColors = Record<BrandingColorField, string | null>;

export const COLOR_FIELD_LABELS: Readonly<Record<BrandingColorField, string>> = {
  primaryLight: "Primary (light)",
  secondaryLight: "Secondary (light)",
  primaryDark: "Primary (dark)",
  secondaryDark: "Secondary (dark)",
};

/** Branding bawaan = default kolom app_settings (palet app/globals.css). */
export const DEFAULT_BRANDING: Branding = { ...DEFAULT_APP_SETTINGS };

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export const isHexColor = (value: unknown): value is string => typeof value === "string" && HEX_RE.test(value);

const toRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** "#RRGGBB" → "H S% L%" (format variabel di app/globals.css, dipakai `hsl(var(--x))`); selain hex → null. */
export function hexToHslTriplet(hex: string): string | null {
  if (!isHexColor(hex)) return null;
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return `${Math.round(h) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** Relative luminance WCAG 2.x (0 = hitam, 1 = putih). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rasio kontras WCAG antara dua warna (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Teks terang (putih) dan gelap (= --foreground light di globals.css). */
export const FOREGROUND_LIGHT = "0 0% 100%";
export const FOREGROUND_DARK = "224 71% 4%";

/**
 * Warna teks di atas `hex`. Putih selama kontrasnya ≥ 3:1 (WCAG untuk teks tebal/komponen UI) — sehingga primary
 * bawaan (#6065F0 / #7377F2) tetap berteks putih seperti tema sekarang; warna terang (kuning, abu muda) → teks gelap.
 */
export const contrastForeground = (hex: string): string =>
  contrastRatio(hex, "#FFFFFF") >= 3 ? FOREGROUND_LIGHT : FOREGROUND_DARK;

/** Variabel tema untuk satu mode (light / dark). Warna tidak valid dilewati (nilai globals.css tetap berlaku). */
export function brandingThemeVars(primary: string, secondary: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const p = hexToHslTriplet(primary);
  if (p) {
    vars["--primary"] = p;
    vars["--primary-foreground"] = contrastForeground(primary);
    vars["--ring"] = p;
  }
  const s = hexToHslTriplet(secondary);
  if (s) {
    vars["--secondary"] = s;
    vars["--secondary-foreground"] = contrastForeground(secondary);
  }
  return vars;
}

const block = (selector: string, vars: Record<string, string>) => {
  const body = Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join("");
  return body ? `${selector}{${body}}` : "";
};

/**
 * CSS override tema dari branding. `html:root` / `html.dark` (spesifisitas 0,1,1) mengalahkan `:root` / `.dark` di
 * globals.css tanpa !important; kedua blok menyetel variabel yang sama sehingga mode dark tetap menang di dark.
 * Hanya nilai hasil hexToHslTriplet yang masuk, jadi string branding tidak bisa menyisipkan CSS.
 */
export const brandingCss = (b: Pick<Branding, BrandingColorField>): string =>
  block("html:root", brandingThemeVars(b.primaryLight, b.secondaryLight)) +
  block("html.dark", brandingThemeVars(b.primaryDark, b.secondaryDark));

/** Branding efektif untuk UI: dari `/auth/current` (sudah login) → `/app-settings/public` → bawaan; warna tak valid diganti per field. */
export function resolveBranding(current?: Branding | null, publicBranding?: Branding | null): Branding {
  const source = current ?? publicBranding;
  if (!source) return DEFAULT_BRANDING;
  const resolved: Branding = {
    appName: source.appName || DEFAULT_BRANDING.appName,
    logo: source.logo || null,
    ...mergeBrandColors(source, DEFAULT_BRANDING),
  };
  return resolved;
}

/** Warna brand per field; null / "" / tidak valid → warna `fallback` (global). */
export function mergeBrandColors(
  colors: Partial<Record<BrandingColorField, string | null | undefined>>,
  fallback: Pick<Branding, BrandingColorField>
): BrandColors {
  const out = {} as BrandColors;
  for (const field of BRANDING_COLOR_FIELDS) {
    const value = colors[field];
    out[field] = isHexColor(value) ? value : fallback[field];
  }
  return out;
}

/** Input hex dari pengguna: "#a1b2c3" / "a1b2c3" → "#A1B2C3"; selain 6 digit hex → null. */
export function normalizeHexInput(text: string): string | null {
  const t = text.trim();
  const withHash = t.startsWith("#") ? t : `#${t}`;
  return isHexColor(withHash) ? withHash.toUpperCase() : null;
}

/** Body warna untuk PATCH (app-settings / shop): null = kembali ke default, hex dinormalisasi huruf besar. */
export function buildColorPatch(colors: NullableBrandColors): NullableBrandColors {
  const out = {} as NullableBrandColors;
  for (const field of BRANDING_COLOR_FIELDS) {
    const value = colors[field];
    out[field] = value && isHexColor(value) ? value.toUpperCase() : null;
  }
  return out;
}

/** Sama dengan validasi POST /api/uploads/logo (server tetap memeriksa isi file). */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const LOGO_ACCEPT = LOGO_TYPES.join(",");
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export function validateLogoFile(file: { type: string; size: number }): string | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return "Logo harus berformat PNG, JPEG, atau WEBP";
  if (file.size <= 0) return "File logo kosong";
  if (file.size > LOGO_MAX_BYTES) return "Ukuran logo maksimal 2 MB";
  return null;
}
