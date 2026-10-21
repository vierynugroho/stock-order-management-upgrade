import { PrismaClient, Roles } from "@prisma/client";
import { DEFAULT_ROLES, OWNER_ROLE_NAME, PERMISSIONS } from "../../server/rbac/catalog";

const prisma = new PrismaClient();

const DEFAULT_BRAND_SLUG = "albana-clodi";

async function ensureDefaultBrand() {
	const shopSetting = await prisma.shopSetting.findFirst();

	return prisma.brand.upsert({
		where: { slug: DEFAULT_BRAND_SLUG },
		update: {
			name: shopSetting?.name || "Albana Clodi",
			description: shopSetting?.description,
			email: shopSetting?.email,
			phoneNumber: shopSetting?.phoneNumber,
			address: shopSetting?.address,
			owner: shopSetting?.owner,
			logo: shopSetting?.logo,
			banner: shopSetting?.banner,
			isActive: true,
		},
		create: {
			name: shopSetting?.name || "Albana Clodi",
			slug: DEFAULT_BRAND_SLUG,
			description: shopSetting?.description,
			email: shopSetting?.email,
			phoneNumber: shopSetting?.phoneNumber,
			address: shopSetting?.address,
			owner: shopSetting?.owner,
			logo: shopSetting?.logo,
			banner: shopSetting?.banner,
			isActive: true,
		},
	});
}

async function seedPermissions() {
	for (const { code, resource, action, description } of PERMISSIONS) {
		await prisma.permission.upsert({
			where: { code },
			update: { resource, action, description },
			create: { code, resource, action, description },
		});
	}
}

async function ensureRole(brandId: string, name: string) {
	return prisma.role.upsert({
		where: {
			brandId_name: {
				brandId,
				name,
			},
		},
		update: {
			isDefault: true,
		},
		create: {
			brandId,
			name,
			isDefault: true,
		},
	});
}

async function syncRolePermissions(roleId: string, allowedCodes: Set<string>) {
	const allowedPermissions = await prisma.permission.findMany({
		where: { code: { in: [...allowedCodes] } },
		select: { id: true },
	});

	for (const permission of allowedPermissions) {
		await prisma.rolePermission.upsert({
			where: {
				roleId_permissionId: {
					roleId,
					permissionId: permission.id,
				},
			},
			update: {},
			create: {
				roleId,
				permissionId: permission.id,
			},
		});
	}
}

async function seedRoles(brandId: string) {
	const allPermissionCodes = new Set<string>(PERMISSIONS.map(({ code }) => code));
	const roleIds: Record<string, string> = {};

	for (const { name, permissions } of DEFAULT_ROLES) {
		const role = await ensureRole(brandId, name);
		await syncRolePermissions(role.id, permissions === "ALL" ? allPermissionCodes : new Set<string>(permissions));
		roleIds[name] = role.id;
	}

	return { ownerRole: { id: roleIds[OWNER_ROLE_NAME] }, adminRole: { id: roleIds.Admin } };
}

async function assignExistingUsersToDefaultBrand(brandId: string, ownerRoleId: string, adminRoleId: string) {
	const users = await prisma.user.findMany({
		select: {
			id: true,
			role: true,
		},
	});

	for (const user of users) {
		const roleId = user.role === Roles.SUPERADMIN ? ownerRoleId : adminRoleId;

		await prisma.userBrandRole.upsert({
			where: {
				userId_brandId: {
					userId: user.id,
					brandId,
				},
			},
			update: {
				roleId,
			},
			create: {
				userId: user.id,
				brandId,
				roleId,
			},
		});
	}
}

export async function RolePermissionSeeder() {
	try {
		console.log("Seeding role and permission data...");

		const brand = await ensureDefaultBrand();
		await seedPermissions();
		const { ownerRole, adminRole } = await seedRoles(brand.id);
		await assignExistingUsersToDefaultBrand(brand.id, ownerRole.id, adminRole.id);

		console.log("Role and permission seeding completed successfully");
	} catch (error) {
		console.error("Error seeding role and permission data:", error);
	}
}
