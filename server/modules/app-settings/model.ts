import { z } from "zod/v3";
import { HEX_COLOR_RE } from "./defaults";

export const BRANDING_COLOR_FIELDS = ["primaryLight", "secondaryLight", "primaryDark", "secondaryDark"] as const;
export type BrandingColorField = (typeof BRANDING_COLOR_FIELDS)[number];

export type Branding = {
	appName: string;
	logo: string | null;
	primaryLight: string;
	secondaryLight: string;
	primaryDark: string;
	secondaryDark: string;
};

export type AppSettingsView = Branding & { updatedAt: Date };

/** Warna #RRGGBB. */
export const HexColorSchema = z.string().regex(HEX_COLOR_RE, "Warna harus berformat hex #RRGGBB");

/**
 * URL logo yang disimpan di DB: URL absolut http(s) (driver s3) atau path root-relative (driver local, mis.
 * `/uploads/brands/<id>/logo-1.png`). Skema lain (javascript:, data:, ftp:) ditolak.
 */
export const LogoUrlSchema = z
	.string()
	.trim()
	.max(2048, "URL logo terlalu panjang")
	// Root-relative: tidak boleh diawali "//" atau "/\" (browser memperlakukannya sebagai URL protocol-relative ke host
	// lain) dan tanpa backslash sama sekali.
	.refine((v) => /^https?:\/\/[^\s\\]+$/i.test(v) || /^\/(?![/\\])[^\s\\]*$/.test(v), "URL logo tidak valid");

/** Nilai warna opsional untuk update: hex, atau null / "" (kembali ke default). */
export const OptionalColorSchema = z.union([HexColorSchema, z.literal(""), z.null()]).optional();

export const UpdateAppSettingsBodySchema = z.object({
	appName: z.string().trim().min(1, "Nama aplikasi tidak boleh kosong").max(100, "Nama aplikasi maksimal 100 karakter").optional(),
	// null / "" = hapus logo (pakai ikon bawaan).
	logo: z.union([LogoUrlSchema, z.literal(""), z.null()]).optional(),
	primaryLight: OptionalColorSchema,
	secondaryLight: OptionalColorSchema,
	primaryDark: OptionalColorSchema,
	secondaryDark: OptionalColorSchema,
});

export const UpdateAppSettingsRequestSchema = z.object({ body: UpdateAppSettingsBodySchema });
export type UpdateAppSettingsInput = z.infer<typeof UpdateAppSettingsBodySchema>;

/** Ambil field dari body mentah secara eksplisit (field lain dibuang). */
export const parseUpdateAppSettingsInput = (body: unknown): UpdateAppSettingsInput => UpdateAppSettingsBodySchema.parse(body);
