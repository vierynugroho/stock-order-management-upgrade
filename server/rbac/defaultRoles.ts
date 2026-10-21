import type { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_ROLES, PERMISSIONS } from "./catalog";

type Db = Prisma.TransactionClient | PrismaClient;
export type DefaultRoleName = (typeof DEFAULT_ROLES)[number]["name"];

/**
 * Pastikan role bawaan (Owner/Admin/Staff) ada di brand dan permission-nya sinkron dengan katalog.
 * Permission yang belum ada di tabel `permissions` dibuat dulu. Aman dipanggil berulang.
 */
export async function ensureDefaultRoles(db: Db, brandId: string): Promise<Record<DefaultRoleName, { id: string }>> {
	for (const { code, resource, action, description } of PERMISSIONS) {
		await db.permission.upsert({
			where: { code },
			update: { resource, action, description },
			create: { code, resource, action, description },
		});
	}
	const permissions = await db.permission.findMany({ select: { id: true, code: true } });
	const idByCode = new Map(permissions.map((p) => [p.code, p.id]));

	const result: Partial<Record<DefaultRoleName, { id: string }>> = {};
	for (const { name, permissions: allowed } of DEFAULT_ROLES) {
		const role = await db.role.upsert({
			where: { brandId_name: { brandId, name } },
			update: { isDefault: true },
			create: { brandId, name, isDefault: true },
			select: { id: true },
		});
		const codes: readonly string[] = allowed === "ALL" ? PERMISSIONS.map((p) => p.code) : allowed;
		const permissionIds = codes.map((code) => {
			const id = idByCode.get(code);
			if (!id) throw new Error(`Permission tidak ditemukan: ${code}`);
			return id;
		});
		await db.rolePermission.createMany({
			data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
			skipDuplicates: true,
		});
		await db.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { notIn: permissionIds } } });
		result[name] = { id: role.id };
	}
	return result as Record<DefaultRoleName, { id: string }>;
}
