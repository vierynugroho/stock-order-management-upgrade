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
  DEFAULT_GRADIENT_END,
  DEFAULT_ACCENT,
  accentTint,
  gradientForeground,
  hslTripletToHex,
  hexToHslTriplet,
  primaryGradientEnd,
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

  it("teks putih hanya bila kontras ≥ 4.5:1 (WCAG AA); warna terang/sedang → teks gelap", () => {
    // Palet default tetap memakai foreground globals.css (pengecualian eksplisit): #7377F2 hanya 3.7:1 dengan putih.
    assert.equal(contrastForeground("#6065F0"), FOREGROUND_LIGHT);
    assert.equal(contrastForeground("#7377F2"), FOREGROUND_LIGHT);
    assert.equal(contrastForeground("#7377f2"), FOREGROUND_LIGHT);
    // Warna non-default sekelas (~3.7:1) kini teks gelap.
    assert.equal(contrastForeground("#7478F2"), FOREGROUND_DARK);
    assert.equal(contrastForeground("#E11D48"), FOREGROUND_LIGHT); // rose 600, ≈4.7:1
    assert.equal(contrastForeground("#0F1629"), "213 31% 91%"); // = .dark --secondary-foreground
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
  it("variabel primary/secondary + foreground + ring + ujung gradient", () => {
    assert.deepEqual(brandingThemeVars("#6065F0", "#F3F4F6", "light"), {
      "--primary": "238 83% 66%",
      "--primary-foreground": FOREGROUND_LIGHT,
      "--ring": "238 83% 66%",
      "--primary-gradient-end": "263 84% 58%",
      "--primary-gradient-foreground": FOREGROUND_LIGHT,
      "--accent": "263 70% 96%",
      "--accent-foreground": "263 84% 54%",
      "--secondary": "220 14% 96%",
      "--secondary-foreground": FOREGROUND_DARK,
    });
  });

  it("warna tidak valid dilewati per pasangan", () => {
    assert.deepEqual(brandingThemeVars("bad", "#000000", "light"), {
      "--secondary": "0 0% 0%",
      "--secondary-foreground": FOREGROUND_LIGHT,
    });
    assert.deepEqual(brandingThemeVars("bad", "bad", "dark"), {});
  });

  it("ujung gradient: palet default = ungu globals.css (light & dark)", () => {
    assert.deepEqual(DEFAULT_GRADIENT_END, { light: "263 84% 58%", dark: "263 84% 65%" });
    assert.equal(primaryGradientEnd("#6065F0", "#F3F4F6", "light"), "263 84% 58%");
    assert.equal(primaryGradientEnd("#7377F2", "#0F1629", "dark"), "263 84% 65%");
    assert.equal(primaryGradientEnd("#6065f0", "#f3f4f6", "light"), "263 84% 58%");
  });

  it("ujung gradient: secondary brand bila diisi (bukan default mode itu), selain itu primary digeser hue +25°", () => {
    // Secondary diisi brand → secondary.
    assert.equal(primaryGradientEnd("#FF0000", "#00FF00", "light"), "120 100% 50%");
    assert.equal(primaryGradientEnd("#FF0000", "#0000FF", "dark"), "240 100% 50%");
    // Secondary = default mode itu (tidak diisi) → hue primary + 25.
    assert.equal(primaryGradientEnd("#FF0000", "#F3F4F6", "light"), "25 100% 50%");
    assert.equal(primaryGradientEnd("#FF0000", "#0F1629", "dark"), "25 100% 50%");
    // Hue berputar melewati 360.
    assert.equal(primaryGradientEnd("#FF0040", "#F3F4F6", "light"), "10 100% 50%");
    // Primary default + secondary brand → secondary brand.
    assert.equal(primaryGradientEnd("#6065F0", "#00FF00", "light"), "120 100% 50%");
    // Primary tidak valid → null.
    assert.equal(primaryGradientEnd("bad", "#00FF00", "light"), null);
    const vars = brandingThemeVars("#FF0000", "#F3F4F6", "light");
    assert.equal(vars["--primary-gradient-end"], "25 100% 50%");
  });

  it("palet default: setiap variabel byte-identik dengan app/globals.css", () => {
    const light = brandingThemeVars("#6065F0", "#F3F4F6", "light");
    const dark = brandingThemeVars("#7377F2", "#0F1629", "dark");
    assert.equal(light["--primary"], "238 83% 66%");
    assert.equal(light["--ring"], "238 83% 66%");
    assert.equal(light["--secondary"], "220 14% 96%");
    assert.equal(dark["--primary"], "238 83% 70%");
    assert.equal(dark["--ring"], "238 83% 70%");
    // hex #0F1629 → 224 46% 11% bila dihitung; default memakai nilai globals.css.
    assert.equal(dark["--secondary"], "223 47% 11%");
    assert.equal(dark["--secondary-foreground"], "213 31% 91%");
  });

  it("CSS light di html:root dan dark di html.dark (mengalahkan :root / .dark di globals.css)", () => {
    const css = brandingCss(DEFAULT_BRANDING);
    assert.equal(
      css,
      "html:root{--primary:238 83% 66%;--primary-foreground:0 0% 100%;--ring:238 83% 66%;--primary-gradient-end:263 84% 58%;--primary-gradient-foreground:0 0% 100%;--accent:263 70% 96%;--accent-foreground:263 84% 54%;--secondary:220 14% 96%;--secondary-foreground:224 71% 4%;}" +
        "html.dark{--primary:238 83% 70%;--primary-foreground:0 0% 100%;--ring:238 83% 70%;--primary-gradient-end:263 84% 65%;--primary-gradient-foreground:0 0% 100%;--accent:263 70% 14%;--accent-foreground:263 84% 70%;--secondary:223 47% 11%;--secondary-foreground:213 31% 91%;}"
    );
    // Nilai tidak valid tidak bisa menyisipkan CSS.
    const evil = brandingCss(brand({ primaryLight: "#000000}body{display:none", secondaryLight: "x", primaryDark: "y", secondaryDark: "z" }));
    assert.equal(evil, "");
  });
});

describe("accentTint (hover/active/selected)", () => {
  it("palet default = --accent / --accent-foreground globals.css", () => {
    assert.deepEqual(DEFAULT_ACCENT, {
      light: { accent: "263 70% 96%", foreground: "263 84% 54%" },
      dark: { accent: "263 70% 14%", foreground: "263 84% 70%" },
    });
    assert.deepEqual(accentTint("#6065F0", "light"), DEFAULT_ACCENT.light);
    assert.deepEqual(accentTint("#7377f2", "dark"), DEFAULT_ACCENT.dark);
  });

  it("brand: tint terang (light) / gelap (dark) dari hue primary, saturasi dibatasi", () => {
    // #E70D4F ≈ 342 89% 48%
    assert.deepEqual(accentTint("#E70D4F", "light"), { accent: "342 70% 96%", foreground: "342 89% 42%" });
    // #F8AADC ≈ 322 85% 82%
    assert.deepEqual(accentTint("#F8AADC", "dark"), { accent: "322 70% 14%", foreground: "322 85% 70%" });
    // Abu-abu (saturasi rendah) tetap abu-abu.
    assert.deepEqual(accentTint("#808080", "light"), { accent: "0 0% 96%", foreground: "0 0% 42%" });
    assert.equal(accentTint("bad", "light"), null);
  });

  it("teks accent ≥ 4.5:1 terhadap latar tint, juga untuk hue terang (kuning, lime)", () => {
    for (const hex of ["#FACC15", "#84CC16", "#22D3EE", "#E70D4F", "#808080"]) {
      for (const mode of ["light", "dark"] as const) {
        const t = accentTint(hex, mode)!;
        const ratio = contrastRatio(hslTripletToHex(t.foreground), hslTripletToHex(t.accent));
        assert.ok(ratio >= 4.5, `${hex} ${mode}: ${t.foreground} on ${t.accent} = ${ratio.toFixed(2)}`);
      }
    }
    // Kuning: teks digelapkan di bawah L 42%.
    const yellow = accentTint("#FACC15", "light")!;
    assert.ok(Number(yellow.foreground.split(" ")[2].replace("%", "")) < 42, yellow.foreground);
  });

  it("brandingThemeVars memakai tint brand; tanpa primary valid tidak menyetel accent", () => {
    const vars = brandingThemeVars("#E70D4F", "#F3F4F6", "light");
    assert.equal(vars["--accent"], "342 70% 96%");
    assert.equal(vars["--accent-foreground"], "342 89% 42%");
    assert.equal(brandingThemeVars("bad", "#000000", "dark")["--accent"], undefined);
  });
});

describe("gradientForeground (teks di atas gradient primary)", () => {
  it("default palet → putih (seperti sekarang)", () => {
    assert.equal(gradientForeground("#6065F0", "#F3F4F6", "light"), FOREGROUND_LIGHT);
    assert.equal(gradientForeground("#7377F2", "#0F1629", "dark"), FOREGROUND_LIGHT);
  });

  it("memilih foreground dengan kontras minimum terbaik di kedua ujung gradient", () => {
    // Primary gelap + secondary sangat terang: putih tak terbaca di ujung terang → teks gelap.
    assert.equal(gradientForeground("#1D4ED8", "#F5F5F5", "light"), FOREGROUND_DARK);
    // Primary gelap + secondary gelap → putih.
    assert.equal(gradientForeground("#1D4ED8", "#312E81", "light"), FOREGROUND_LIGHT);
    // Primary terang tanpa secondary (hue +25) → teks gelap.
    assert.equal(gradientForeground("#FACC15", "#F3F4F6", "light"), FOREGROUND_DARK);
    const vars = brandingThemeVars("#1D4ED8", "#F5F5F5", "light");
    assert.equal(vars["--primary-gradient-foreground"], FOREGROUND_DARK);
    assert.equal(vars["--primary-foreground"], FOREGROUND_LIGHT);
  });

  it("hslTripletToHex membalik hexToHslTriplet (±1 per kanal)", () => {
    assert.equal(hslTripletToHex("0 100% 50%"), "#FF0000");
    assert.equal(hslTripletToHex("0 0% 100%"), "#FFFFFF");
    assert.equal(hslTripletToHex("240 100% 50%"), "#0000FF");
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
