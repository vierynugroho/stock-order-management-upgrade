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

/** "H S% L%" → "#RRGGBB" (untuk menghitung kontras nilai turunan seperti tint accent / ujung gradient). */
export function hslTripletToHex(triplet: string): string {
  const [h, sPct, lPct] = triplet.split(" ");
  const hue = Number(h);
  const sat = Number(sPct.replace("%", "")) / 100;
  const light = Number(lPct.replace("%", "")) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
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
 * Foreground palet bawaan persis seperti app/globals.css (pengecualian eksplisit dari aturan kontras): #7377F2 hanya
 * ±3.7:1 dengan putih tetapi tema bawaan memakai teks putih; secondary dark memakai `213 31% 91%`.
 */
const DEFAULT_FOREGROUNDS: Readonly<Record<string, string>> = {
  [DEFAULT_APP_SETTINGS.primaryLight]: FOREGROUND_LIGHT,
  [DEFAULT_APP_SETTINGS.primaryDark]: FOREGROUND_LIGHT,
  [DEFAULT_APP_SETTINGS.secondaryLight]: FOREGROUND_DARK,
  [DEFAULT_APP_SETTINGS.secondaryDark]: "213 31% 91%",
};

/**
 * Warna teks di atas `hex`: putih bila kontrasnya dengan putih ≥ 4.5:1 (WCAG AA teks normal), selain itu teks gelap.
 * Nilai palet bawaan memakai foreground globals.css (DEFAULT_FOREGROUNDS).
 */
export const contrastForeground = (hex: string): string =>
  DEFAULT_FOREGROUNDS[hex.toUpperCase()] ??
  (contrastRatio(hex, "#FFFFFF") >= 4.5 ? FOREGROUND_LIGHT : FOREGROUND_DARK);

export type ThemeMode = "light" | "dark";

/**
 * Triplet palet bawaan persis seperti app/globals.css: konversi hex → HSL tidak selalu kembali ke nilai aslinya
 * (#0F1629 → 224 46% 11%, padahal globals.css `223 47% 11%`).
 */
const DEFAULT_TRIPLETS: Readonly<Record<string, string>> = {
  [DEFAULT_APP_SETTINGS.primaryLight]: "238 83% 66%",
  [DEFAULT_APP_SETTINGS.secondaryLight]: "220 14% 96%",
  [DEFAULT_APP_SETTINGS.primaryDark]: "238 83% 70%",
  [DEFAULT_APP_SETTINGS.secondaryDark]: "223 47% 11%",
};

/** Triplet untuk variabel tema: nilai globals.css untuk warna bawaan, selain itu hexToHslTriplet. */
const themeTriplet = (hex: string): string | null =>
  isHexColor(hex) ? DEFAULT_TRIPLETS[hex.toUpperCase()] ?? hexToHslTriplet(hex) : null;

/** Ujung gradient bawaan (`.gradient-primary` / `.gradient-text`) = --purple globals.css per mode. */
export const DEFAULT_GRADIENT_END: Readonly<Record<ThemeMode, string>> = { light: "263 84% 58%", dark: "263 84% 65%" };

const DEFAULT_COLORS: Readonly<Record<ThemeMode, { primary: string; secondary: string }>> = {
  light: { primary: DEFAULT_APP_SETTINGS.primaryLight, secondary: DEFAULT_APP_SETTINGS.secondaryLight },
  dark: { primary: DEFAULT_APP_SETTINGS.primaryDark, secondary: DEFAULT_APP_SETTINGS.secondaryDark },
};

/** Geser hue triplet "H S% L%" sebanyak `deg` derajat. */
const shiftHue = (triplet: string, deg: number) => {
  const [h, ...rest] = triplet.split(" ");
  return [String((Number(h) + deg + 360) % 360), ...rest].join(" ");
};

/**
 * Ujung gradient primary untuk satu mode (triplet HSL; null bila primary tidak valid):
 * - palet bawaan (primary & secondary = default mode itu) → ungu globals.css;
 * - secondary diisi brand (≠ default mode itu) → secondary;
 * - selain itu → primary dengan hue +25° (jarak hue primary → ungu di palet bawaan).
 * Branding dari server sudah efektif (fallback global), jadi "diisi" = berbeda dari default.
 */
export function primaryGradientEnd(primary: string, secondary: string, mode: ThemeMode): string | null {
  const p = hexToHslTriplet(primary);
  if (!p) return null;
  const def = DEFAULT_COLORS[mode];
  const secondaryValid = isHexColor(secondary);
  const secondaryIsDefault = !secondaryValid || secondary.toUpperCase() === def.secondary;
  if (primary.toUpperCase() === def.primary && secondaryIsDefault) return DEFAULT_GRADIENT_END[mode];
  if (!secondaryIsDefault) return hexToHslTriplet(secondary);
  return shiftHue(p, 25);
}

/** --accent / --accent-foreground bawaan globals.css (hover, item aktif, menu terpilih). */
export const DEFAULT_ACCENT: Readonly<Record<ThemeMode, { accent: string; foreground: string }>> = {
  light: { accent: "263 70% 96%", foreground: "263 84% 54%" },
  dark: { accent: "263 70% 14%", foreground: "263 84% 70%" },
};

/**
 * Tint accent dari primary brand: hue primary, saturasi latar maks. 70%; light = latar sangat terang (L 96%) + teks
 * L 42%, dark = latar gelap (L 14%) + teks L 70%. Primary bawaan → nilai globals.css persis. null bila tidak valid.
 */
export function accentTint(primary: string, mode: ThemeMode): { accent: string; foreground: string } | null {
  const p = hexToHslTriplet(primary);
  if (!p) return null;
  if (primary.toUpperCase() === DEFAULT_COLORS[mode].primary) return DEFAULT_ACCENT[mode];
  const [h, sPct] = p.split(" ");
  const sat = Number(sPct.replace("%", ""));
  const accent = `${h} ${Math.min(sat, 70)}% ${mode === "light" ? 96 : 14}%`;
  const bg = hslTripletToHex(accent);
  // Mulai dari L 42% (light) / 70% (dark), geser menjauhi latar sampai kontras ≥ 4.5:1 (hue terang: kuning, lime).
  const step = mode === "light" ? -1 : 1;
  let l = mode === "light" ? 42 : 70;
  while (l > 0 && l < 100 && contrastRatio(hslTripletToHex(`${h} ${sat}% ${l}%`), bg) < 4.5) l += step;
  return { accent, foreground: `${h} ${sat}% ${l}%` };
}

const minContrast = (fg: string, stops: string[]) => Math.min(...stops.map((s) => contrastRatio(hslTripletToHex(fg), s)));

/**
 * Teks di atas gradient primary (primary → ujung gradient): foreground terang/gelap dengan kontras minimum terbaik di
 * kedua ujung. Palet bawaan → putih (seperti tema sekarang).
 */
export function gradientForeground(primary: string, secondary: string, mode: ThemeMode): string {
  const def = DEFAULT_COLORS[mode];
  if (primary.toUpperCase() === def.primary && (!isHexColor(secondary) || secondary.toUpperCase() === def.secondary)) {
    return FOREGROUND_LIGHT;
  }
  const end = primaryGradientEnd(primary, secondary, mode);
  if (!end) return contrastForeground(primary);
  const stops = [primary, hslTripletToHex(end)];
  return minContrast(FOREGROUND_LIGHT, stops) >= minContrast(FOREGROUND_DARK, stops) ? FOREGROUND_LIGHT : FOREGROUND_DARK;
}

/** Variabel tema untuk satu mode (light / dark). Warna tidak valid dilewati (nilai globals.css tetap berlaku). */
export function brandingThemeVars(primary: string, secondary: string, mode: ThemeMode): Record<string, string> {
  const vars: Record<string, string> = {};
  const p = themeTriplet(primary);
  if (p) {
    vars["--primary"] = p;
    vars["--primary-foreground"] = contrastForeground(primary);
    vars["--ring"] = p;
    vars["--primary-gradient-end"] = primaryGradientEnd(primary, secondary, mode) ?? p;
    vars["--primary-gradient-foreground"] = gradientForeground(primary, secondary, mode);
    const tint = accentTint(primary, mode);
    if (tint) {
      vars["--accent"] = tint.accent;
      vars["--accent-foreground"] = tint.foreground;
    }
  }
  const s = themeTriplet(secondary);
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
  block("html:root", brandingThemeVars(b.primaryLight, b.secondaryLight, "light")) +
  block("html.dark", brandingThemeVars(b.primaryDark, b.secondaryDark, "dark"));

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
