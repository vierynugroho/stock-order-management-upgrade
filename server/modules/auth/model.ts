import { z } from "zod/v3";

export const LoginSchema = z.object({
	body: z.object({
		email: z.string().email("Email tidak valid"),
		password: z.string().min(6, "Password minimal 6 karakter"),
	}),
});

export const SwitchBrandSchema = z.object({
	body: z.object({
		// null = kembali ke mode Global (hanya platform admin).
		brandId: z.string({ required_error: "brandId wajib diisi" }).uuid("brandId tidak valid").nullable(),
	}),
});

export const UpdateProfileSchema = z.object({
	body: z.object({
		fullname: z.string().min(1, "Nama tidak boleh kosong").optional(),
		email: z.string().email("Email tidak valid").optional(),
		password: z.string().min(6, "Password minimal 6 karakter").optional(),
		confirmPassword: z.string().min(6, "Konfirmasi password minimal 6 karakter").optional(),
		phoneNumber: z.string().regex(/^\d+$/, "Nomor telepon harus berupa angka").optional(),
	}),
});

export type UpdateProfileType = z.infer<typeof UpdateProfileSchema>;
export type SwitchBrandType = z.infer<typeof SwitchBrandSchema>;
export type LoginType = z.infer<typeof LoginSchema>;
