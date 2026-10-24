import { LogoUrlSchema, OptionalColorSchema } from "@/server/modules/app-settings/model";
import { z } from "zod/v3";

// Logo brand: URL hasil POST /api/uploads/logo (string), null / "" = hapus (pakai logo global). File (alur upload
// lama lewat form-data) masih diterima tetapi diabaikan.
const LogoFieldSchema = z
	.union([LogoUrlSchema, z.literal(""), z.null(), z.custom<object>((v) => typeof v === "object" && v !== null)])
	.optional();

// Warna tema brand: hex #RRGGBB, null / "" = kembali ke default global (app_settings).
const brandingFields = {
	primaryLight: OptionalColorSchema,
	secondaryLight: OptionalColorSchema,
	primaryDark: OptionalColorSchema,
	secondaryDark: OptionalColorSchema,
};

export const CreateShopSettingSchema = z.object({
	body: z.object({
		name: z.string().min(1, "Nama toko tidak boleh kosong"),
		description: z.string().optional(),
		email: z.string().email("Email tidak valid").optional(),
		phoneNumber: z.string().regex(/^\d+$/, "Nomor telepon harus berupa angka").optional(),
		address: z.string().optional(),
		owner: z.string().optional(),
		logo: LogoFieldSchema,
		banner: z.any().optional().describe("File banner toko"),
		...brandingFields,
	}),
});

export const UpdateShopSettingSchema = z.object({
	body: z.object({
		name: z.string().min(1, "Nama toko tidak boleh kosong").optional(),
		description: z.string().optional(),
		email: z.string().email("Email tidak valid").optional(),
		phoneNumber: z.string().regex(/^\d+$/, "Nomor telepon harus berupa angka").optional(),
		address: z.string().optional(),
		owner: z.string().optional(),
		logo: LogoFieldSchema,
		banner: z.any().optional().describe("File banner toko"),
		...brandingFields,
	}),
});

export type CreateShopSettingType = z.infer<typeof CreateShopSettingSchema>;
export type UpdateShopSettingType = z.infer<typeof UpdateShopSettingSchema>;
