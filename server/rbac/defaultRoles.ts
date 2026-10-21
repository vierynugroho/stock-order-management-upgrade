import type { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_ROLES, PERMISSIONS } from "./catalog";

type Db = Prisma.TransactionClient | PrismaClient;
export type DefaultRoleName = (typeof DEFAULT_ROLES)[number]["name"];

/**
 * Pastikan role bawaan (Brand Admin/Brand User) ada di brand. Katalog permission di-upsert; Brand Admin selalu
 * memegang semua kode (hanya menambah). Permission Brand User diisi dari template HANYA saat role baru dibuat, sehingga
 * kustomisasi brand yang sudah ada tidak pernah ditimpa. Aman dipanggil berulang.
 */
export async function ensurePermissionCatalog(db: Db): Promise<void> {
	const existing = await db.permission.findMany({ select: { code: true, resource: true, action: true, description: true } });
	const byCode = new Map(existing.map((p) => [p.code, p]));
	const missing = PERMISSIONS.filter((p) => !byCode.has(p.code));
	if (missing.length) {
		await db.permission.createMany({
			data: missing.map(({ code, resource, action, description }) => ({ code, resource, action, description })),
			skipDuplicates: true,
		});
	}
	for (const { code, resource, action, description } of PERMISSIONS) {
		const cur = byCode.get(code);
		if (cur && (cur.resource !== resource || cur.action !== action || (cur.description ?? null) !== (description ?? null))) {
			await db.permission.update({ where: { code }, data: { resource, action, description } });
		}
	}
}

/** `skipCatalog`: pemanggil sudah menjalankan ensurePermissionCatalog (mis. di luar transaksi). */
export async function ensureDefaultRoles(
	db: Db,
	brandId: string,
	options: { skipCatalog?: boolean } = {},
): Promise<Record<DefaultRoleName, { id: string }>> {
	if (!options.skipCatalog) await ensurePermissionCatalog(db);
	const permissions = await db.permission.findMany({ select: { id: true, code: true } });
	const idByCode = new Map(permissions.map((p) => [p.code, p.id]));

	const result: Partial<Record<DefaultRoleName, { id: string }>> = {};
	for (const { name, permissions: allowed } of DEFAULT_ROLES) {
		const existing = await db.role.findUnique({
			where: { brandId_name: { brandId, name } },
			select: { id: true },
		});
		const role = existing ?? (await db.role.create({ data: { brandId, name, isDefault: true }, select: { id: true } }));
		const isBrandAdmin = allowed === "ALL";
		// Brand Admin: selalu lengkap (hanya menambah). Brand User: template hanya saat role baru dibuat.
		if (isBrandAdmin || !existing) {
			const codes: readonly string[] = isBrandAdmin ? PERMISSIONS.map((p) => p.code) : allowed;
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
