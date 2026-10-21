import { z } from "zod/v3";

const uuid = z.string().uuid("id tidak valid");

const RoleBodySchema = z.object({
	name: z
		.string({ required_error: "Nama role wajib diisi" })
		.trim()
		.min(1, "Nama role wajib diisi")
		.max(50, "Nama role maksimal 50 karakter"),
	permissionCodes: z.array(z.string(), {
		required_error: "permissionCodes wajib diisi",
		invalid_type_error: "permissionCodes harus berupa array",
	}),
});

export const CreateRoleRequestSchema = z.object({ body: RoleBodySchema });
export const UpdateRoleRequestSchema = z.object({ params: z.object({ id: uuid }), body: RoleBodySchema });
export const RoleIdRequestSchema = z.object({ params: z.object({ id: uuid }) });

export type RoleInput = z.infer<typeof RoleBodySchema>;

export type RoleView = {
	id: string;
	name: string;
	isDefault: boolean;
	isBrandAdmin: boolean;
	memberCount: number;
	permissionCodes: string[];
};

export type PermissionGroup = {
	resource: string;
	permissions: { code: string; action: string; description: string }[];
};

/** Ambil field role dari body mentah secara eksplisit (nama di-trim, field lain dibuang). */
export const parseRoleInput = (body: unknown): RoleInput => RoleBodySchema.parse(body);
