// Resolusi akses user di sebuah brand: keanggotaan, role, dan kode permission. Dibaca dari DB setiap request
// (tidak disematkan di token) sehingga perubahan role langsung berlaku.
import { basePrisma } from "@/server/config/prisma";
import { PERMISSIONS, type PermissionCode } from "./catalog";

export type BrandRef = { id: string; name: string; slug: string };
export type RoleRef = { id: string; name: string };
export type BrandAccess = { brand: BrandRef; role: RoleRef | null; permissions: PermissionCode[] };
export type AccessUser = { id: string; isPlatformAdmin: boolean };

const ALL_CODES: PermissionCode[] = PERMISSIONS.map((p) => p.code);
const KNOWN_CODES = new Set<string>(ALL_CODES);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Akses user ke brand `brandId` (satu query). `null` bila brand tidak ada / nonaktif, atau user bukan anggota
 * dan bukan platform admin. Platform admin selalu mendapat semua kode; `role` = role keanggotaannya bila ada.
 */
export async function resolveAccess(user: AccessUser, brandId: string): Promise<BrandAccess | null> {
	if (!UUID_RE.test(brandId)) return null;

	const brand = await basePrisma().brand.findUnique({
		where: { id: brandId },
		select: {
			id: true,
			name: true,
			slug: true,
			isActive: true,
			userBrandRoles: {
				where: { userId: user.id },
				select: {
					role: {
						select: {
							id: true,
							name: true,
							rolePermissions: { select: { permission: { select: { code: true } } } },
						},
					},
				},
			},
		},
	});
	if (!brand || !brand.isActive) return null;

	const membership = brand.userBrandRoles[0];
	if (!membership && !user.isPlatformAdmin) return null;

	const role = membership ? { id: membership.role.id, name: membership.role.name } : null;
	const permissions = user.isPlatformAdmin
		? [...ALL_CODES]
		: membership.role.rolePermissions
				.map((rp) => rp.permission.code)
				.filter((code): code is PermissionCode => KNOWN_CODES.has(code));

	return { brand: { id: brand.id, name: brand.name, slug: brand.slug }, role, permissions };
}

/** Brand aktif yang bisa dimasuki user (platform admin: semua brand aktif), urut nama. */
export async function listBrands(user: AccessUser): Promise<(BrandRef & { role: RoleRef | null })[]> {
	const brands = await basePrisma().brand.findMany({
		where: user.isPlatformAdmin ? { isActive: true } : { isActive: true, userBrandRoles: { some: { userId: user.id } } },
		select: {
			id: true,
			name: true,
			slug: true,
			userBrandRoles: { where: { userId: user.id }, select: { role: { select: { id: true, name: true } } } },
		},
		orderBy: { name: "asc" },
	});

	return brands.map((b) => ({
		id: b.id,
		name: b.name,
		slug: b.slug,
		role: b.userBrandRoles[0]?.role ?? null,
	}));
}
