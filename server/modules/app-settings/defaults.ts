// Nilai default app_settings = palet tema aktif di app/globals.css (HSL → hex). Harus sama dengan DEFAULT kolom di
// prisma/sql/014_branding_and_app_settings.sql dan schema.prisma (dicek oleh tests/migrate/branding-stock.test.ts).
export const DEFAULT_APP_SETTINGS = {
	appName: "Stock Management",
	logo: null,
	// --primary: 238 83% 66%
	primaryLight: "#6065F0",
	// --secondary: 220 14% 96%
	secondaryLight: "#F3F4F6",
	// .dark --primary: 238 83% 70%
	primaryDark: "#7377F2",
	// .dark --secondary: 223 47% 11%
	secondaryDark: "#0F1629",
} as const;

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
