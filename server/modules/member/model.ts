import { z } from "zod/v3";

const uuid = (field: string) => z.string({ required_error: `${field} wajib diisi` }).uuid(`${field} tidak valid`);

export const AddMemberBodySchema = z.object({
	email: z.string({ required_error: "Email wajib diisi" }).trim().email("Email tidak valid"),
	fullname: z.string().trim().min(1, "Nama tidak boleh kosong").max(100, "Nama maksimal 100 karakter").optional(),
	phoneNumber: z.string().trim().regex(/^\d+$/, "Nomor telepon harus berupa angka").optional(),
	// Hanya dipakai saat email belum terdaftar (user baru, minimal 8 karakter — dicek di service); untuk user lama
	// field ini diabaikan apa pun nilainya.
	password: z.unknown().optional(),
	roleId: uuid("roleId"),
});

const ChangeRoleBodySchema = z.object({ roleId: uuid("roleId") });
const MemberParamsSchema = z.object({ userId: uuid("userId") });

export const AddMemberRequestSchema = z.object({ body: AddMemberBodySchema });
export const ChangeMemberRoleRequestSchema = z.object({ params: MemberParamsSchema, body: ChangeRoleBodySchema });
export const RemoveMemberRequestSchema = z.object({ params: MemberParamsSchema });

export type AddMemberInput = z.infer<typeof AddMemberBodySchema>;
export type NewMemberFields = Omit<AddMemberInput, "roleId">;

/** Ambil field dari body mentah secara eksplisit (field lain, mis. isPlatformAdmin/brandId, dibuang). */
export const parseAddMemberInput = (body: unknown): AddMemberInput => AddMemberBodySchema.parse(body);
export const parseChangeRoleInput = (body: unknown) => ChangeRoleBodySchema.parse(body);

export type MemberView = {
	userId: string;
	fullname: string | null;
	email: string | null;
	phoneNumber: string | null;
	role: { id: string; name: string };
};
