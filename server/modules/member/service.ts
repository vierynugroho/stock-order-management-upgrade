// Anggota brand aktif: daftar, tambah (user baru dibuat / user lama ditautkan), ganti role, keluarkan.
// Tabel RBAC tidak di-scope otomatis, jadi semua query memakai basePrisma() dengan brandId terverifikasi dari ctx.
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { isRecordNotFound, isUniqueViolation } from "@/server/common/utils/prismaErrors";
import { basePrisma } from "@/server/config/prisma";
import {
	type Actor,
	actorIsBrandAdmin,
	codesMissingFromActor,
	isBrandAdminRole,
	notInBrand,
	permissionNotOwned,
} from "@/server/modules/role/service";
import { BRAND_USER_ROLE_NAME } from "@/server/rbac/catalog";
import { Prisma, Roles } from "@prisma/client";
import bcrypt from "bcrypt";
import { StatusCodes } from "http-status-codes";
import type { AddMemberInput, MemberView, NewMemberFields } from "./model";

const BCRYPT_COST = 10;
const MIN_PASSWORD_LENGTH = 8;

const memberSelect = {
	user: { select: { id: true, fullname: true, email: true, phoneNumber: true } },
	role: { select: { id: true, name: true, isDefault: true } },
} satisfies Prisma.UserBrandRoleSelect;

type MemberRow = Prisma.UserBrandRoleGetPayload<{ select: typeof memberSelect }>;

const toView = (m: MemberRow): MemberView => ({
	userId: m.user.id,
	fullname: m.user.fullname,
	email: m.user.email,
	phoneNumber: m.user.phoneNumber,
	role: { id: m.role.id, name: m.role.name },
});

const forbidden = (reason: string) => ServiceResponse.failure(`Forbidden - ${reason}`, null, StatusCodes.FORBIDDEN);
const brandAdminOnly = () => forbidden("hanya Brand Admin atau Superadmin yang dapat memberikan/mencabut role Brand Admin");
const alreadyMember = () => ServiceResponse.failure("User sudah menjadi anggota brand ini", null, StatusCodes.CONFLICT);
const emailTaken = () => ServiceResponse.failure("Email sudah terdaftar, coba lagi", null, StatusCodes.CONFLICT);
const memberChanged = () =>
	ServiceResponse.failure("Data anggota berubah, muat ulang lalu coba lagi", null, StatusCodes.CONFLICT);
const lastBrandAdmin = () =>
	ServiceResponse.failure("Brand minimal harus memiliki satu Brand Admin", null, StatusCodes.BAD_REQUEST);

class LastBrandAdminError extends Error {}

type Db = Prisma.TransactionClient | ReturnType<typeof basePrisma>;

/** Nilai enum `users.role` (dibaca Express lama) untuk role brand: hanya role bawaan; role kustom → `null` (biarkan). */
export const legacyRoleFor = (role: { name: string; isDefault: boolean }): Roles | null => {
	if (isBrandAdminRole(role)) return Roles.BRAND_ADMIN;
	if (role.isDefault && role.name === BRAND_USER_ROLE_NAME) return Roles.BRAND_USER;
	return null;
};

/** Sinkronkan `users.role` dengan role brand tujuan. SUPERADMIN / platform admin tidak pernah diturunkan. */
async function syncLegacyRole(db: Db, userId: string, role: { name: string; isDefault: boolean }) {
	const value = legacyRoleFor(role);
	if (!value) return;
	await db.user.updateMany({
		where: {
			id: userId,
			isPlatformAdmin: false,
			OR: [{ role: null }, { role: { not: Roles.SUPERADMIN } }],
		},
		data: { role: value },
	});
}

const findMembership = (brandId: string, userId: string) =>
	basePrisma().userBrandRole.findUnique({
		where: { userId_brandId: { userId, brandId } },
		select: { id: true, ...memberSelect },
	});

const findRole = (brandId: string, roleId: string) =>
	basePrisma().role.findFirst({
		where: { id: roleId, brandId },
		select: { id: true, name: true, isDefault: true, rolePermissions: { select: { permission: { select: { code: true } } } } },
	});

type AssignableRole = NonNullable<Awaited<ReturnType<typeof findRole>>>;

/** Batas pemberian hak: role Brand Admin hanya oleh Brand Admin/Superadmin; isi role harus subset permission pelaku. */
async function checkAssignable(actor: Actor, role: AssignableRole) {
	if (isBrandAdminRole(role) && !(await actorIsBrandAdmin(actor))) return brandAdminOnly();
	const missing = codesMissingFromActor(
		actor,
		role.rolePermissions.map((rp) => rp.permission.code),
	);
	if (missing.length) return permissionNotOwned(missing);
	return null;
}

/**
 * Jalankan perubahan yang mengurangi jumlah Brand Admin. Baris role Brand Admin dikunci (FOR UPDATE) agar dua pencabutan
 * bersamaan tidak sama-sama lolos; ditolak bila tidak ada Brand Admin lain selain `userId`.
 */
async function withoutLosingLastBrandAdmin<T>(
	brandId: string,
	brandAdminRoleId: string,
	userId: string,
	mutate: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
	return basePrisma().$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM roles WHERE id = ${brandAdminRoleId}::uuid FOR UPDATE`;
		const others = await tx.userBrandRole.count({ where: { brandId, roleId: brandAdminRoleId, userId: { not: userId } } });
		if (others === 0) throw new LastBrandAdminError();
		return mutate(tx);
	});
}

class MemberService {
	public async list(brandId: string) {
		const members = await basePrisma().userBrandRole.findMany({
			where: { brandId },
			select: memberSelect,
			orderBy: [{ user: { fullname: "asc" } }, { user: { email: "asc" } }],
		});
		return ServiceResponse.success("Berhasil mengambil daftar anggota", members.map(toView));
	}

	public async add(actor: Actor, input: AddMemberInput) {
		const role = await findRole(actor.brandId, input.roleId);
		if (!role) return notInBrand();
		const denied = await checkAssignable(actor, role);
		if (denied) return denied;

		return this.attachWithVerifiedRole(actor.brandId, role.id, input);
	}

	/**
	 * Tautkan (user lama) atau buat (user baru) anggota ke brand dengan role `roleId`, TANPA memeriksa role maupun hak
	 * pemberi. Hanya boleh dipanggil setelah pemanggil memverifikasi bahwa `roleId` milik brand `brandId` dan bahwa
	 * pelaku berhak memberikan role itu (lihat `add` dan `platformService.addBrandAdmin`). Jangan dipanggil langsung dari
	 * request / route handler.
	 */
	public async attachWithVerifiedRole(brandId: string, roleId: string, input: NewMemberFields) {
		const db = basePrisma();
		const existing = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });

		try {
			if (existing) {
				// User lama: hanya ditautkan. Password & profilnya tidak pernah diubah lewat endpoint ini.
				const linked = await db.userBrandRole.findUnique({
					where: { userId_brandId: { userId: existing.id, brandId } },
					select: { id: true },
				});
				if (linked) return alreadyMember();
				const member = await db.$transaction(async (tx) => {
					const created = await tx.userBrandRole.create({
						data: { userId: existing.id, brandId, roleId },
						select: memberSelect,
					});
					await syncLegacyRole(tx, existing.id, created.role);
					return created;
				});
				return ServiceResponse.success("Anggota berhasil ditambahkan", toView(member), StatusCodes.CREATED);
			}

			if (!input.fullname || !input.password) {
				return ServiceResponse.failure(
					"Email belum terdaftar: fullname dan password wajib diisi",
					null,
					StatusCodes.BAD_REQUEST,
				);
			}
			// Panjang password hanya diwajibkan saat user baru dibuat (untuk user lama field ini diabaikan).
			if (typeof input.password !== "string" || input.password.length < MIN_PASSWORD_LENGTH) {
				return ServiceResponse.failure(
					`Password minimal ${MIN_PASSWORD_LENGTH} karakter`,
					null,
					StatusCodes.BAD_REQUEST,
				);
			}
			const password = await bcrypt.hash(input.password, BCRYPT_COST);
			const member = await db.$transaction(async (tx) => {
				const user = await tx.user.create({
					data: {
						email: input.email,
						fullname: input.fullname,
						phoneNumber: input.phoneNumber ?? null,
						password,
						createdAt: new Date(),
					},
					select: { id: true },
				});
				const created = await tx.userBrandRole.create({
					data: { userId: user.id, brandId, roleId },
					select: memberSelect,
				});
				await syncLegacyRole(tx, user.id, created.role);
				return created;
			});
			return ServiceResponse.success("Anggota berhasil ditambahkan", toView(member), StatusCodes.CREATED);
		} catch (error) {
			// Balapan dengan request lain di antara pengecekan dan insert: email yang sama baru saja didaftarkan
			// (users.email), atau user yang sama baru saja ditautkan ke brand ini (user_brand_roles).
			if (isUniqueViolation(error, "email")) return emailTaken();
			if (isUniqueViolation(error)) return alreadyMember();
			throw error;
		}
	}

	public async changeRole(actor: Actor, userId: string, roleId: string) {
		if (userId === actor.user.id) return forbidden("tidak bisa mengubah role diri sendiri");

		const membership = await findMembership(actor.brandId, userId);
		if (!membership) return notInBrand();
		const role = await findRole(actor.brandId, roleId);
		if (!role) return notInBrand();

		const wasBrandAdmin = isBrandAdminRole(membership.role);
		if (wasBrandAdmin && !(await actorIsBrandAdmin(actor))) return brandAdminOnly();
		const denied = await checkAssignable(actor, role);
		if (denied) return denied;

		if (wasBrandAdmin && !isBrandAdminRole(role)) {
			try {
				const updated = await withoutLosingLastBrandAdmin(actor.brandId, membership.role.id, userId, async (tx) => {
					const row = await tx.userBrandRole.update({
						where: { id: membership.id },
						data: { roleId: role.id },
						select: memberSelect,
					});
					await syncLegacyRole(tx, userId, role);
					return row;
				});
				return ServiceResponse.success("Role anggota berhasil diubah", toView(updated));
			} catch (error) {
				if (error instanceof LastBrandAdminError) return lastBrandAdmin();
				throw error;
			}
		}

		// Tulis kondisional: hanya bila role keanggotaan masih yang dibaca di atas (keputusan Brand Admin/hak pemberi
		// diambil dari role itu). Bila berubah di antara baca dan tulis (mis. baru dijadikan Brand Admin), tolak.
		try {
			const updated = await basePrisma().$transaction(async (tx) => {
				const row = await tx.userBrandRole.update({
					where: { id: membership.id, roleId: membership.role.id },
					data: { roleId: role.id },
					select: memberSelect,
				});
				await syncLegacyRole(tx, userId, role);
				return row;
			});
			return ServiceResponse.success("Role anggota berhasil diubah", toView(updated));
		} catch (error) {
			if (isRecordNotFound(error)) return memberChanged();
			throw error;
		}
	}

	public async remove(actor: Actor, userId: string) {
		if (userId === actor.user.id) return forbidden("tidak bisa mengeluarkan diri sendiri dari brand");

		const membership = await findMembership(actor.brandId, userId);
		if (!membership) return notInBrand();

		// Hanya keanggotaan di brand ini yang dihapus; akun user tetap ada.
		if (isBrandAdminRole(membership.role)) {
			if (!(await actorIsBrandAdmin(actor))) return brandAdminOnly();
			try {
				await withoutLosingLastBrandAdmin(actor.brandId, membership.role.id, userId, (tx) =>
					tx.userBrandRole.deleteMany({ where: { id: membership.id, brandId: actor.brandId } }),
				);
			} catch (error) {
				if (error instanceof LastBrandAdminError) return lastBrandAdmin();
				throw error;
			}
		} else {
			// Tulis kondisional (lihat changeRole): role berubah sejak dibaca → tolak, jangan hapus tanpa syarat.
			const { count } = await basePrisma().userBrandRole.deleteMany({
				where: { id: membership.id, brandId: actor.brandId, roleId: membership.role.id },
			});
			if (count === 0) return memberChanged();
		}
		return ServiceResponse.success("Anggota berhasil dikeluarkan dari brand", null);
	}
}

export const memberService = new MemberService();
