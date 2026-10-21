import type { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_ROLES, PERMISSIONS } from "./catalog";

type Db = Prisma.TransactionClient | PrismaClient;
export type DefaultRoleName = (typeof DEFAULT_ROLES)[number]["name"];

/**
 * Pastikan role bawaan (Owner/Admin/Staff) ada di brand. Katalog permission di-upsert; Owner selalu memegang semua
 * kode (hanya menambah). Permission Admin/Staff diisi dari template HANYA saat role baru dibuat, sehingga kustomisasi
 * brand yang sudah ada tidak pernah ditimpa. Aman dipanggil berulang.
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
		const existing = await db.role.findUnique({
			where: { brandId_name: { brandId, name } },
			select: { id: true },
		});
		const role = existing ?? (await db.role.create({ data: { brandId, name, isDefault: true }, select: { id: true } }));
		const isOwner = allowed === "ALL";
		// Owner: selalu lengkap (hanya menambah). Admin/Staff: template hanya saat role baru dibuat.
		if (isOwner || !existing) {
			const codes: readonly string[] = isOwner ? PERMISSIONS.map((p) => p.code) : allowed;
			const permissionIds = codes.map((code) => {
				const id = idByCode.get(code);
				if (!id) throw new Error(`Permission tidak ditemukan: ${code}`);
				return id;
			});
			await db.rolePermission.createMany({
				data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
				skipDuplicates: true,
			});
		}
		result[name] = { id: role.id };
	}
	return result as Record<DefaultRoleName, { id: string }>;
}
