import { type PrismaClient, Roles } from "@prisma/client";
import { BRAND_ADMIN_ROLE_NAME, LEGACY_ADMIN_PERMISSIONS, LEGACY_ADMIN_ROLE_NAME } from "../../server/rbac/catalog";
import type { ensureDefaultRoles } from "../../server/rbac/defaultRoles";

export const DEFAULT_BRAND_SLUG = "albana-clodi";

export async function ensureDefaultBrand(prisma: PrismaClient) {
	const shopSetting = await prisma.shopSetting.findFirst();
	const data = {
		name: shopSetting?.name || "Albana Clodi",
		description: shopSetting?.description,
		email: shopSetting?.email,
		phoneNumber: shopSetting?.phoneNumber,
		address: shopSetting?.address,
		owner: shopSetting?.owner,
		logo: shopSetting?.logo,
		banner: shopSetting?.banner,
		isActive: true,
	};

	// Brand yang sudah ada (mis. dari migrasi 007 atau diubah admin) tidak ditimpa.
	return prisma.brand.upsert({
		where: { slug: DEFAULT_BRAND_SLUG },
		update: {},
		create: { slug: DEFAULT_BRAND_SLUG, ...data },
	});
}

/**
 * Pastikan role kustom warisan "Admin" (bukan role bawaan) ada di brand, untuk user ADMIN lama. Bila belum ada dibuat
 * dengan LEGACY_ADMIN_PERMISSIONS; bila sudah ada (mis. hasil prisma/sql/013 atau diubah Brand Admin) tidak disentuh.
 * Katalog permission harus sudah ada (ensureDefaultRoles dipanggil lebih dulu).
 */
export async function ensureLegacyAdminRole(prisma: PrismaClient, brandId: string): Promise<{ id: string }> {
	const existing = await prisma.role.findUnique({
		where: { brandId_name: { brandId, name: LEGACY_ADMIN_ROLE_NAME } },
		select: { id: true },
	});
	if (existing) return existing;
	const permissions = await prisma.permission.findMany({
		where: { code: { in: [...LEGACY_ADMIN_PERMISSIONS] } },
		select: { id: true },
	});
	if (permissions.length !== LEGACY_ADMIN_PERMISSIONS.length) throw new Error("Katalog permission belum lengkap");
	return prisma.role.create({
		data: {
			brandId,
			name: LEGACY_ADMIN_ROLE_NAME,
			isDefault: false,
			rolePermissions: { create: permissions.map((p) => ({ permissionId: p.id })) },
		},
		select: { id: true },
	});
}

/**
 * Tautkan user ke brand: SUPERADMIN -> Brand Admin, ADMIN -> role kustom "Admin"; role NULL dilewati; tautan yang
 * sudah ada tidak ditimpa.
 */
export async function linkUsersToBrand(
	prisma: PrismaClient,
	brandId: string,
	roles: Awaited<ReturnType<typeof ensureDefaultRoles>>,
	legacyAdmin: { id: string },
) {
	const users = await prisma.user.findMany({ select: { id: true, role: true } });

	for (const user of users) {
		const role =
			user.role === Roles.SUPERADMIN ? roles[BRAND_ADMIN_ROLE_NAME] : user.role === Roles.ADMIN ? legacyAdmin : null;
		if (!role) continue;

		await prisma.userBrandRole.upsert({
			where: { userId_brandId: { userId: user.id, brandId } },
			update: {},
			create: { userId: user.id, brandId, roleId: role.id },
		});
	}
}
