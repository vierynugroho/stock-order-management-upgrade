// Manajemen brand level platform (hanya platform admin). Bukan brand-scoped: selalu basePrisma().
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { isUniqueViolation } from "@/server/common/utils/prismaErrors";
import { basePrisma } from "@/server/config/prisma";
import { memberService } from "@/server/modules/member/service";
import { isBrandAdminRole } from "@/server/modules/role/service";
import { BRAND_ADMIN_ROLE_NAME } from "@/server/rbac/catalog";
import { ensureDefaultRoles, ensurePermissionCatalog } from "@/server/rbac/defaultRoles";
import { Prisma } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import type { CreateBrandInput, PlatformBrandRoleView, PlatformBrandRolesView, PlatformBrandView } from "./model";

const slugTaken = () => ServiceResponse.failure("Slug brand sudah digunakan", null, StatusCodes.CONFLICT);

const brandSelect = { id: true, name: true, slug: true, isActive: true } satisfies Prisma.BrandSelect;

/** Urutan tampilan: Brand Admin, role bawaan lain, lalu role kustom; masing-masing alfabet. */
const roleRank = (role: Pick<PlatformBrandRoleView, "isBrandAdmin" | "isDefault">) =>
	role.isBrandAdmin ? 0 : role.isDefault ? 1 : 2;
const byName = (a: string, b: string) => a.localeCompare(b, "id", { sensitivity: "base" }) || a.localeCompare(b);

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

	/** Role sebuah brand beserta jumlah izin & anggotanya (hanya id/nama/email anggota, tanpa field sensitif). */
	public async listBrandRoles(brandId: string) {
		const db = basePrisma();
		const brand = await db.brand.findUnique({ where: { id: brandId }, select: { id: true, name: true, slug: true } });
		if (!brand) return ServiceResponse.failure("Data tidak ditemukan", null, StatusCodes.NOT_FOUND);
		const rows = await db.role.findMany({
			where: { brandId },
			select: {
				id: true,
				name: true,
				isDefault: true,
				_count: { select: { rolePermissions: true } },
				userBrandRoles: {
					select: { user: { select: { id: true, fullname: true, email: true } } },
					orderBy: [{ user: { fullname: "asc" } }, { user: { email: "asc" } }],
				},
			},
		});
		const roles: PlatformBrandRoleView[] = rows
			.map((r) => ({
				id: r.id,
				name: r.name,
				isDefault: r.isDefault,
				isBrandAdmin: isBrandAdminRole(r),
				permissionCount: r._count.rolePermissions,
				memberCount: r.userBrandRoles.length,
				members: r.userBrandRoles.map(({ user }) => ({ userId: user.id, fullname: user.fullname, email: user.email })),
			}))
			.sort((a, b) => roleRank(a) - roleRank(b) || byName(a.name, b.name));
		const view: PlatformBrandRolesView = { brand, roles };
		return ServiceResponse.success("Berhasil mengambil daftar role brand", view);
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
