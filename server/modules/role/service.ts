// Role & katalog permission per brand. Tabel RBAC tidak di-scope otomatis oleh extension Prisma, jadi setiap query
// memakai basePrisma() dan SELALU difilter dengan brandId terverifikasi dari ctx (bukan dari body).
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { isRecordNotFound, isUniqueViolation } from "@/server/common/utils/prismaErrors";
import { basePrisma } from "@/server/config/prisma";
import type { AuthUser } from "@/server/http/auth";
import { BRAND_REF_NOT_FOUND } from "@/server/http/brandRefs";
import type { HandlerContext } from "@/server/http/handler";
import type { BrandAccess } from "@/server/rbac/access";
import { BRAND_ADMIN_ROLE_NAME, PERMISSIONS } from "@/server/rbac/catalog";
import { Prisma } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import type { PermissionGroup, RoleInput, RoleView } from "./model";

/** Pelaku aksi: user login + akses terverifikasi di brand aktif. */
export type Actor = { user: AuthUser; access: BrandAccess; brandId: string };

/** Ambil Actor dari ctx route ber-`permission` (guard menjamin user, access, brandId terisi). */
export function actorOf(ctx: Pick<HandlerContext, "user" | "access" | "brandId">): Actor {
	if (!ctx.user || !ctx.access || !ctx.brandId) throw new Error("Route ini wajib memakai guard permission");
	return { user: ctx.user, access: ctx.access, brandId: ctx.brandId };
}

const CATALOG_ORDER = new Map<string, number>(PERMISSIONS.map((p, i) => [p.code, i]));
const sortCodes = (codes: string[]) =>
	[...codes].sort((a, b) => (CATALOG_ORDER.get(a) ?? Infinity) - (CATALOG_ORDER.get(b) ?? Infinity) || a.localeCompare(b));

export const notInBrand = () => ServiceResponse.failure(BRAND_REF_NOT_FOUND, null, StatusCodes.NOT_FOUND);
const forbidden = (reason: string) => ServiceResponse.failure(`Forbidden - ${reason}`, null, StatusCodes.FORBIDDEN);

/** Role Brand Admin = role bawaan bernama BRAND_ADMIN_ROLE_NAME di brand. */
export const isBrandAdminRole = (role: { name: string; isDefault: boolean }) => role.isDefault && role.name === BRAND_ADMIN_ROLE_NAME;

/** Pelaku dianggap Brand Admin bila Superadmin (platform admin), atau role keanggotaannya di brand aktif adalah role Brand Admin. */
export async function actorIsBrandAdmin(actor: Actor): Promise<boolean> {
	if (actor.user.isPlatformAdmin) return true;
	if (!actor.access.role) return false;
	const role = await basePrisma().role.findFirst({
		where: { id: actor.access.role.id, brandId: actor.brandId },
		select: { name: true, isDefault: true },
	});
	return Boolean(role && isBrandAdminRole(role));
}

/** Kode yang tidak dimiliki pelaku (platform admin memiliki semua kode lewat access.permissions). */
export const codesMissingFromActor = (actor: Actor, codes: readonly string[]) => {
	const own = new Set<string>(actor.access.permissions);
	return codes.filter((code) => !own.has(code));
};

export const permissionNotOwned = (missing: string[]) =>
	forbidden(`tidak bisa memberikan permission yang tidak Anda miliki: ${missing.join(", ")}`);

const roleSelect = {
	id: true,
	name: true,
	isDefault: true,
	_count: { select: { userBrandRoles: true } },
	rolePermissions: { select: { permission: { select: { code: true } } } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof roleSelect }>;

const toView = (role: RoleRow): RoleView => ({
	id: role.id,
	name: role.name,
	isDefault: role.isDefault,
	isBrandAdmin: isBrandAdminRole(role),
	memberCount: role._count.userBrandRoles,
	permissionCodes: sortCodes(role.rolePermissions.map((rp) => rp.permission.code)),
});

const findRole = (brandId: string, id: string) =>
	basePrisma().role.findFirst({ where: { id, brandId }, select: roleSelect });

const KNOWN_CODES = new Set<string>(PERMISSIONS.map((p) => p.code));

/**
 * Validasi kode permission (unik, dikenal katalog, dimiliki pelaku) lalu petakan ke id baris `permissions`.
 * Mengembalikan ServiceResponse gagal (400/403) atau daftar id.
 */
async function resolvePermissionIds(actor: Actor, codes: string[]): Promise<ServiceResponse<unknown> | string[]> {
	const unique = [...new Set(codes)];
	const unknown = unique.filter((code) => !KNOWN_CODES.has(code));
	if (unknown.length) {
		return ServiceResponse.failure(`Kode permission tidak dikenal: ${unknown.join(", ")}`, { unknown }, StatusCodes.BAD_REQUEST);
	}
	const missing = codesMissingFromActor(actor, unique);
	if (missing.length) return permissionNotOwned(missing);

	const rows = await basePrisma().permission.findMany({ where: { code: { in: unique } }, select: { id: true, code: true } });
	if (rows.length !== unique.length) {
		const found = new Set(rows.map((r) => r.code));
		throw new Error(`Permission katalog belum ada di DB: ${unique.filter((c) => !found.has(c)).join(", ")}`);
	}
	return rows.map((r) => r.id);
}

const duplicateName = (name: string) =>
	ServiceResponse.failure(`Role dengan nama "${name}" sudah ada di brand ini`, null, StatusCodes.CONFLICT);

/** Nama role unik per brand, tanpa membedakan huruf besar/kecil. */
const nameTaken = async (brandId: string, name: string, exceptId?: string) =>
	Boolean(
		await basePrisma().role.findFirst({
			where: { brandId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
			select: { id: true },
		}),
	);

class RoleService {
	/** Katalog permission dikelompokkan per resource (urutan katalog). */
	public listPermissions() {
		const groups = new Map<string, PermissionGroup>();
		for (const { code, resource, action, description } of PERMISSIONS) {
			let group = groups.get(resource);
			if (!group) {
				group = { resource, permissions: [] };
				groups.set(resource, group);
			}
			group.permissions.push({ code, action, description });
		}
		return ServiceResponse.success("Berhasil mengambil daftar permission", [...groups.values()]);
	}

	public async list(brandId: string) {
		const roles = await basePrisma().role.findMany({
			where: { brandId },
			select: roleSelect,
			orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }, { name: "asc" }],
		});
		return ServiceResponse.success("Berhasil mengambil daftar role", roles.map(toView));
	}

	public async detail(brandId: string, id: string) {
		const role = await findRole(brandId, id);
		if (!role) return notInBrand();
		return ServiceResponse.success("Berhasil mengambil role", toView(role));
	}

	public async create(actor: Actor, input: RoleInput) {
		const permissionIds = await resolvePermissionIds(actor, input.permissionCodes);
		if (!Array.isArray(permissionIds)) return permissionIds;
		if (await nameTaken(actor.brandId, input.name)) return duplicateName(input.name);

		try {
			const role = await basePrisma().role.create({
				data: {
					brandId: actor.brandId,
					name: input.name,
					isDefault: false,
					rolePermissions: { create: permissionIds.map((permissionId) => ({ permissionId })) },
				},
				select: roleSelect,
			});
			return ServiceResponse.success("Role berhasil dibuat", toView(role), StatusCodes.CREATED);
		} catch (error) {
			if (isUniqueViolation(error)) return duplicateName(input.name);
			throw error;
		}
	}

	public async update(actor: Actor, id: string, input: RoleInput) {
		const role = await findRole(actor.brandId, id);
		if (!role) return notInBrand();
		if (isBrandAdminRole(role)) return forbidden("role Brand Admin tidak bisa diubah");

		const permissionIds = await resolvePermissionIds(actor, input.permissionCodes);
		if (!Array.isArray(permissionIds)) return permissionIds;

		if (role.isDefault && input.name !== role.name) {
			return ServiceResponse.failure("Nama role bawaan tidak bisa diubah", null, StatusCodes.BAD_REQUEST);
		}
		if (await nameTaken(actor.brandId, input.name, role.id)) return duplicateName(input.name);

		try {
			const updated = await basePrisma().$transaction(async (tx) => {
				await tx.role.update({ where: { id: role.id }, data: { name: input.name } });
				await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
				await tx.rolePermission.createMany({
					data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
				});
				return tx.role.findUniqueOrThrow({ where: { id: role.id }, select: roleSelect });
			});
			return ServiceResponse.success("Role berhasil diperbarui", toView(updated));
		} catch (error) {
			if (isUniqueViolation(error)) return duplicateName(input.name);
			// Role dihapus oleh request lain di antara pengecekan dan update.
			if (isRecordNotFound(error)) return notInBrand();
			throw error;
		}
	}

	public async remove(actor: Actor, id: string) {
		const role = await findRole(actor.brandId, id);
		if (!role) return notInBrand();
		if (role.isDefault) {
			return ServiceResponse.failure("Role bawaan tidak bisa dihapus", null, StatusCodes.BAD_REQUEST);
		}
		const inUse = () =>
			ServiceResponse.failure("Role masih dipakai anggota dan tidak bisa dihapus", null, StatusCodes.BAD_REQUEST);
		if (role._count.userBrandRoles > 0) return inUse();

		try {
			// role_permissions ikut terhapus (ON DELETE CASCADE).
			await basePrisma().role.delete({ where: { id: role.id } });
		} catch (error) {
			// Anggota ditautkan di antara pengecekan dan delete: FK user_brand_roles.role_id menolak (RESTRICT).
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return inUse();
			throw error;
		}
		return ServiceResponse.success("Role berhasil dihapus", null);
	}
}

export const roleService = new RoleService();
