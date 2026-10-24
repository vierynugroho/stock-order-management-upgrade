import { z } from "zod/v3";
import { AddMemberBodySchema, type NewMemberFields } from "@/server/modules/member/model";

const optionalText = (field: string, max: number) =>
	z.string().trim().min(1, `${field} tidak boleh kosong`).max(max, `${field} maksimal ${max} karakter`).optional();

const CreateBrandBodySchema = z.object({
	name: z.string({ required_error: "Nama wajib diisi" }).trim().min(1, "Nama tidak boleh kosong").max(100, "Nama maksimal 100 karakter"),
	slug: z
		.string({ required_error: "Slug wajib diisi" })
		.trim()
		.min(1, "Slug tidak boleh kosong")
		.max(100, "Slug maksimal 100 karakter")
		.regex(/^[a-z0-9-]+$/, "Slug hanya boleh huruf kecil, angka, dan tanda hubung"),
	email: z.string().trim().email("Email tidak valid").optional(),
	phoneNumber: z.string().trim().regex(/^\d+$/, "Nomor telepon harus berupa angka").optional(),
	address: optionalText("Alamat", 500),
});

const BrandParamsSchema = z.object({ id: z.string({ required_error: "id wajib diisi" }).uuid("id tidak valid") });
const AddBrandAdminBodySchema = AddMemberBodySchema.omit({ roleId: true });

export const CreateBrandRequestSchema = z.object({ body: CreateBrandBodySchema });
export const AddBrandAdminRequestSchema = z.object({ params: BrandParamsSchema, body: AddBrandAdminBodySchema });
export const BrandRolesRequestSchema = z.object({ params: BrandParamsSchema });

export type CreateBrandInput = z.infer<typeof CreateBrandBodySchema>;

/** Ambil field dari body mentah secara eksplisit (field lain dibuang). */
export const parseCreateBrandInput = (body: unknown): CreateBrandInput => CreateBrandBodySchema.parse(body);
export const parseAddBrandAdminInput = (body: unknown): NewMemberFields => AddBrandAdminBodySchema.parse(body);

export type PlatformBrandView = { id: string; name: string; slug: string; isActive: boolean; memberCount: number };

export type PlatformBrandRoleView = {
	id: string;
	name: string;
	isDefault: boolean;
	isBrandAdmin: boolean;
	permissionCount: number;
	memberCount: number;
	members: { userId: string; fullname: string | null; email: string | null }[];
};

export type PlatformBrandRolesView = {
	brand: { id: string; name: string; slug: string };
	roles: PlatformBrandRoleView[];
};
