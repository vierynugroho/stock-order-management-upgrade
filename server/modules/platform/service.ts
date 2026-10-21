// Manajemen brand level platform (hanya platform admin). Bukan brand-scoped: selalu basePrisma().
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { isUniqueViolation } from "@/server/common/utils/prismaErrors";
import { basePrisma } from "@/server/config/prisma";
import { memberService } from "@/server/modules/member/service";
import { BRAND_ADMIN_ROLE_NAME } from "@/server/rbac/catalog";
import { ensureDefaultRoles, ensurePermissionCatalog } from "@/server/rbac/defaultRoles";
import { Prisma } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import type { CreateBrandInput, PlatformBrandView } from "./model";

const slugTaken = () => ServiceResponse.failure("Slug brand sudah digunakan", null, StatusCodes.CONFLICT);

const brandSelect = { id: true, name: true, slug: true, isActive: true } satisfies Prisma.BrandSelect;

class PlatformService {
	public async listBrands() {
		const brands = await basePrisma().brand.findMany({
			select: { ...brandSelect, _count: { select: { userBrandRoles: true } } },
			orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
		});
		const view: PlatformBrandView[] = brands.map(({ _count, ...b }) => ({ ...b, memberCount: _count.userBrandRoles }));
		return ServiceResponse.success("Berhasil mengambil daftar brand", view);
	}

	public async createBrand(input: CreateBrandInput) {
		const db = basePrisma();
		if (await db.brand.findUnique({ where: { slug: input.slug }, select: { id: true } })) return slugTaken();
		// Katalog permission di-upsert di luar transaksi agar transaksi hanya berisi brand + role.
		await ensurePermissionCatalog(db);
		try {
			// Brand + 2 role bawaan (Brand Admin, Brand User) dalam satu transaksi: bila gagal, tidak ada brand yatim.
			const created = await db.$transaction(async (tx) => {
				const brand = await tx.brand.create({
					data: {
						name: input.name,
						slug: input.slug,
						email: input.email ?? null,
						phoneNumber: input.phoneNumber ?? null,
						address: input.address ?? null,
					},
					select: brandSelect,
				});
				const roles = await ensureDefaultRoles(tx, brand.id, { skipCatalog: true });
				return { ...brand, memberCount: 0, roles: Object.entries(roles).map(([name, r]) => ({ id: r.id, name })) };
			}, { timeout: 15000 });
			return ServiceResponse.success("Brand berhasil dibuat", created, StatusCodes.CREATED);
		} catch (error) {
			// Hanya balapan slug yang berarti "slug sudah dipakai"; pelanggaran unik lain dilempar ulang (→ 500).
			if (isUniqueViolation(error, "slug")) return slugTaken();
			throw error;
		}
	}

	/** Tambah anggota dengan role Brand Admin brand tersebut (role selalu Brand Admin, tidak bisa dipilih). */
	public async addBrandAdmin(brandId: string, input: Parameters<typeof memberService.attachWithVerifiedRole>[2]) {
		const db = basePrisma();
		const brand = await db.brand.findUnique({ where: { id: brandId }, select: { id: true } });
		if (!brand) return ServiceResponse.failure("Data tidak ditemukan", null, StatusCodes.NOT_FOUND);
		const brandAdmin = await db.role.findFirst({
			where: { brandId, name: BRAND_ADMIN_ROLE_NAME, isDefault: true },
			select: { id: true },
		});
		if (!brandAdmin) return ServiceResponse.failure("Data tidak ditemukan", null, StatusCodes.NOT_FOUND);
		// Role Brand Admin baru saja dibaca dari brand ini dan pelaku sudah dijamin Superadmin (guard route).
		return memberService.attachWithVerifiedRole(brandId, brandAdmin.id, input);
	}
}

export const platformService = new PlatformService();
