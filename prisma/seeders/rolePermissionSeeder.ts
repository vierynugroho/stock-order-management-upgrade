import { type PrismaClient, Roles } from "@prisma/client";
import { ensureDefaultRoles } from "../../server/rbac/defaultRoles";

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

/** Tautkan user ke brand: SUPERADMIN -> Owner, ADMIN -> Admin; role NULL dilewati; tautan yang sudah ada tidak ditimpa. */
export async function linkUsersToBrand(
	prisma: PrismaClient,
	brandId: string,
	roles: Awaited<ReturnType<typeof ensureDefaultRoles>>,
) {
	const users = await prisma.user.findMany({ select: { id: true, role: true } });

	for (const user of users) {
		const role = user.role === Roles.SUPERADMIN ? roles.Owner : user.role === Roles.ADMIN ? roles.Admin : null;
		if (!role) continue;

		await prisma.userBrandRole.upsert({
			where: { userId_brandId: { userId: user.id, brandId } },
			update: {},
			create: { userId: user.id, brandId, roleId: role.id },
		});
	}
}
