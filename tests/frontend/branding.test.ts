// Unit test logika branding murni (lib/branding.ts): hex → variabel CSS, kontras foreground, merge branding efektif.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  brandingCss,
  brandingThemeVars,
  buildColorPatch,
  contrastForeground,
  contrastRatio,
  DEFAULT_BRANDING,
  FOREGROUND_DARK,
  FOREGROUND_LIGHT,
  hexToHslTriplet,
  isHexColor,
  LOGO_MAX_BYTES,
  mergeBrandColors,
  normalizeHexInput,
  relativeLuminance,
  resolveBranding,
  validateLogoFile,
} from "../../lib/branding";
import type { Branding } from "../../types/api";

const brand = (overrides: Partial<Branding> = {}): Branding => ({
  appName: "Toko",
  logo: null,
  primaryLight: "#112233",
  secondaryLight: "#445566",
  primaryDark: "#778899",
  secondaryDark: "#AABBCC",
  ...overrides,
});

describe("hexToHslTriplet", () => {
  it("palet default menghasilkan nilai HSL app/globals.css (selisih pembulatan hex ≤ 1)", () => {
    assert.equal(hexToHslTriplet("#6065F0"), "238 83% 66%");
    assert.equal(hexToHslTriplet("#F3F4F6"), "220 14% 96%");
    assert.equal(hexToHslTriplet("#7377F2"), "238 83% 70%");
    // 223 47% 11% → hex #0F1629 kehilangan presisi; kembali ke HSL selisih ≤ 1 per komponen.
    assert.equal(hexToHslTriplet("#0F1629"), "224 46% 11%");
  });

  it("warna dasar, abu-abu, dan huruf kecil", () => {
    assert.equal(hexToHslTriplet("#FF0000"), "0 100% 50%");
    assert.equal(hexToHslTriplet("#00ff00"), "120 100% 50%");
    assert.equal(hexToHslTriplet("#0000FF"), "240 100% 50%");
    assert.equal(hexToHslTriplet("#FFFFFF"), "0 0% 100%");
    assert.equal(hexToHslTriplet("#000000"), "0 0% 0%");
    assert.equal(hexToHslTriplet("#808080"), "0 0% 50%");
  });

  it("bukan #RRGGBB → null (tidak pernah masuk ke CSS)", () => {
    for (const bad of ["", "#FFF", "FF0000", "#GG0000", "#FF00001", "red", "#ff0000;}body{", null, undefined]) {
      assert.equal(hexToHslTriplet(bad as string), null, String(bad));
      assert.equal(isHexColor(bad), false, String(bad));
    }
    assert.equal(isHexColor("#a1B2c3"), true);
  });
});

describe("kontras foreground", () => {
  it("luminance & rasio kontras WCAG", () => {
    assert.equal(relativeLuminance("#FFFFFF"), 1);
    assert.equal(relativeLuminance("#000000"), 0);
    assert.equal(Math.round(contrastRatio("#FFFFFF", "#000000")), 21);
    assert.equal(contrastRatio("#777777", "#777777"), 1);
  });

  it("warna gelap/sedang → teks putih; warna terang → teks gelap", () => {
    // Palet default primary (light & dark) tetap memakai teks putih seperti globals.css.
    assert.equal(contrastForeground("#6065F0"), FOREGROUND_LIGHT);
    assert.equal(contrastForeground("#7377F2"), FOREGROUND_LIGHT);
    assert.equal(contrastForeground("#0F1629"), FOREGROUND_LIGHT);
    assert.equal(contrastForeground("#000000"), FOREGROUND_LIGHT);
    assert.equal(contrastForeground("#F3F4F6"), FOREGROUND_DARK);
    assert.equal(contrastForeground("#FFFFFF"), FOREGROUND_DARK);
    assert.equal(contrastForeground("#FACC15"), FOREGROUND_DARK); // kuning
    assert.equal(contrastForeground("#22D3EE"), FOREGROUND_DARK); // cyan terang
    assert.equal(FOREGROUND_LIGHT, "0 0% 100%");
    assert.equal(FOREGROUND_DARK, "224 71% 4%");
  });
});

describe("brandingThemeVars & brandingCss", () => {
  it("variabel primary/secondary + foreground + ring", () => {
    assert.deepEqual(brandingThemeVars("#6065F0", "#F3F4F6"), {
      "--primary": "238 83% 66%",
      "--primary-foreground": FOREGROUND_LIGHT,
      "--ring": "238 83% 66%",
      "--secondary": "220 14% 96%",
      "--secondary-foreground": FOREGROUND_DARK,
    });
  });

  it("warna tidak valid dilewati per pasangan", () => {
    assert.deepEqual(brandingThemeVars("bad", "#000000"), {
      "--secondary": "0 0% 0%",
      "--secondary-foreground": FOREGROUND_LIGHT,
    });
    assert.deepEqual(brandingThemeVars("bad", "bad"), {});
  });

  it("CSS light di html:root dan dark di html.dark (mengalahkan :root / .dark di globals.css)", () => {
    const css = brandingCss(DEFAULT_BRANDING);
    assert.equal(
      css,
      "html:root{--primary:238 83% 66%;--primary-foreground:0 0% 100%;--ring:238 83% 66%;--secondary:220 14% 96%;--secondary-foreground:224 71% 4%;}" +
        "html.dark{--primary:238 83% 70%;--primary-foreground:0 0% 100%;--ring:238 83% 70%;--secondary:224 46% 11%;--secondary-foreground:0 0% 100%;}"
    );
    // Nilai tidak valid tidak bisa menyisipkan CSS.
    const evil = brandingCss(brand({ primaryLight: "#000000}body{display:none", secondaryLight: "x", primaryDark: "y", secondaryDark: "z" }));
    assert.equal(evil, "");
  });
});

describe("resolveBranding & mergeBrandColors", () => {
  it("current (sudah login) > public app-settings > default", () => {
    const current = brand({ appName: "Current" });
    const pub = brand({ appName: "Public" });
    assert.equal(resolveBranding(current, pub).appName, "Current");
    assert.equal(resolveBranding(null, pub).appName, "Public");
    assert.equal(resolveBranding(undefined, undefined), DEFAULT_BRANDING);
    assert.equal(DEFAULT_BRANDING.appName, "Stock Management");
    assert.equal(DEFAULT_BRANDING.primaryLight, "#6065F0");
  });

  it("warna tidak valid dari server diganti per field dengan default", () => {
    const resolved = resolveBranding(brand({ primaryLight: "oops", logo: "" }), null);
    assert.equal(resolved.primaryLight, DEFAULT_BRANDING.primaryLight);
    assert.equal(resolved.secondaryLight, "#445566");
    assert.equal(resolved.logo, null);
  });

  it("warna brand per field, null/kosong → warna global", () => {
    const global = brand();
    assert.deepEqual(mergeBrandColors({ primaryLight: "#FF0000", secondaryLight: null, primaryDark: "", secondaryDark: undefined }, global), {
      primaryLight: "#FF0000",
      secondaryLight: "#445566",
      primaryDark: "#778899",
      secondaryDark: "#AABBCC",
    });
  });
});

describe("input warna & logo", () => {
  it("normalizeHexInput menerima dengan/tanpa # dan menyeragamkan huruf besar", () => {
    assert.equal(normalizeHexInput("#a1b2c3"), "#A1B2C3");
    assert.equal(normalizeHexInput(" a1b2c3 "), "#A1B2C3");
    assert.equal(normalizeHexInput("#abc"), null);
    assert.equal(normalizeHexInput("zzzzzz"), null);
  });

  it("buildColorPatch: null → null (kembali ke default), hex → huruf besar", () => {
    assert.deepEqual(buildColorPatch({ primaryLight: "#ff0000", secondaryLight: null, primaryDark: "#00FF00", secondaryDark: null }), {
      primaryLight: "#FF0000",
      secondaryLight: null,
      primaryDark: "#00FF00",
      secondaryDark: null,
    });
  });

  it("validateLogoFile: PNG/JPEG/WEBP ≤ 2 MB", () => {
    assert.equal(LOGO_MAX_BYTES, 2 * 1024 * 1024);
    assert.equal(validateLogoFile({ type: "image/png", size: 1000 }), null);
    assert.equal(validateLogoFile({ type: "image/jpeg", size: LOGO_MAX_BYTES }), null);
    assert.equal(validateLogoFile({ type: "image/webp", size: 1 }), null);
    assert.equal(validateLogoFile({ type: "image/svg+xml", size: 10 }), "Logo harus berformat PNG, JPEG, atau WEBP");
    assert.equal(validateLogoFile({ type: "image/gif", size: 10 }), "Logo harus berformat PNG, JPEG, atau WEBP");
    assert.equal(validateLogoFile({ type: "image/png", size: LOGO_MAX_BYTES + 1 }), "Ukuran logo maksimal 2 MB");
    assert.equal(validateLogoFile({ type: "image/png", size: 0 }), "File logo kosong");
  });
});
