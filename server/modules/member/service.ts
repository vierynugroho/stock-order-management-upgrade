// Anggota brand aktif: daftar, tambah (user baru dibuat / user lama ditautkan), ganti role, keluarkan.
// Tabel RBAC tidak di-scope otomatis, jadi semua query memakai basePrisma() dengan brandId terverifikasi dari ctx.
import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { basePrisma } from "@/server/config/prisma";
import {
	type Actor,
	actorIsOwner,
	codesMissingFromActor,
	isOwnerRole,
	notInBrand,
	permissionNotOwned,
} from "@/server/modules/role/service";
import { Prisma } from "@prisma/client";
import bcrypt from "bcrypt";
import { StatusCodes } from "http-status-codes";
import type { AddMemberInput, MemberView, NewMemberFields } from "./model";

const BCRYPT_COST = 10;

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
const ownerOnly = () => forbidden("role Owner hanya bisa diberikan atau dicabut oleh Owner atau platform admin");
const alreadyMember = () => ServiceResponse.failure("User sudah menjadi anggota brand ini", null, StatusCodes.CONFLICT);
const lastOwner = () =>
	ServiceResponse.failure("Brand minimal harus memiliki satu Owner", null, StatusCodes.BAD_REQUEST);

class LastOwnerError extends Error {}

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

/** Batas pemberian hak: role Owner hanya oleh Owner/platform admin; isi role harus subset permission pelaku. */
async function checkAssignable(actor: Actor, role: AssignableRole) {
	if (isOwnerRole(role) && !(await actorIsOwner(actor))) return ownerOnly();
	const missing = codesMissingFromActor(
		actor,
		role.rolePermissions.map((rp) => rp.permission.code),
	);
	if (missing.length) return permissionNotOwned(missing);
	return null;
}

/**
 * Jalankan perubahan yang mengurangi jumlah Owner. Baris role Owner dikunci (FOR UPDATE) agar dua pencabutan
 * bersamaan tidak sama-sama lolos; ditolak bila tidak ada Owner lain selain `userId`.
 */
async function withoutLosingLastOwner(
	brandId: string,
	ownerRoleId: string,
	userId: string,
	mutate: (tx: Prisma.TransactionClient) => Promise<unknown>,
) {
	await basePrisma().$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM roles WHERE id = ${ownerRoleId}::uuid FOR UPDATE`;
		const others = await tx.userBrandRole.count({ where: { brandId, roleId: ownerRoleId, userId: { not: userId } } });
		if (others === 0) throw new LastOwnerError();
		await mutate(tx);
	});
}

const isUniqueViolation = (error: unknown) =>
	error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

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

		return this.attach(actor.brandId, role.id, input);
	}

	/** Tautkan (user lama) atau buat (user baru) anggota ke brand dengan role tertentu; role sudah diverifikasi pemanggil. */
	public async attach(brandId: string, roleId: string, input: NewMemberFields) {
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
				const member = await db.userBrandRole.create({
					data: { userId: existing.id, brandId, roleId },
					select: memberSelect,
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
				return tx.userBrandRole.create({
					data: { userId: user.id, brandId, roleId },
					select: memberSelect,
				});
			});
			return ServiceResponse.success("Anggota berhasil ditambahkan", toView(member), StatusCodes.CREATED);
		} catch (error) {
			// Balapan: email dibuat / user ditautkan oleh request lain di antara pengecekan dan insert.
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

		const wasOwner = isOwnerRole(membership.role);
		if (wasOwner && !(await actorIsOwner(actor))) return ownerOnly();
		const denied = await checkAssignable(actor, role);
		if (denied) return denied;

		const update = (tx: Prisma.TransactionClient | ReturnType<typeof basePrisma>) =>
			tx.userBrandRole.update({ where: { id: membership.id }, data: { roleId: role.id }, select: memberSelect });

		if (wasOwner && !isOwnerRole(role)) {
			try {
				await withoutLosingLastOwner(actor.brandId, membership.role.id, userId, update);
			} catch (error) {
				if (error instanceof LastOwnerError) return lastOwner();
				throw error;
			}
			const updated = await findMembership(actor.brandId, userId);
			if (!updated) return notInBrand();
			return ServiceResponse.success("Role anggota berhasil diubah", toView(updated));
		}

		const updated = await update(basePrisma());
		return ServiceResponse.success("Role anggota berhasil diubah", toView(updated));
	}

	public async remove(actor: Actor, userId: string) {
		if (userId === actor.user.id) return forbidden("tidak bisa mengeluarkan diri sendiri dari brand");

		const membership = await findMembership(actor.brandId, userId);
		if (!membership) return notInBrand();

		// Hanya keanggotaan di brand ini yang dihapus; akun user tetap ada.
		const remove = (tx: Prisma.TransactionClient | ReturnType<typeof basePrisma>) =>
			tx.userBrandRole.deleteMany({ where: { id: membership.id, brandId: actor.brandId } });

		if (isOwnerRole(membership.role)) {
			if (!(await actorIsOwner(actor))) return ownerOnly();
			try {
				await withoutLosingLastOwner(actor.brandId, membership.role.id, userId, remove);
			} catch (error) {
				if (error instanceof LastOwnerError) return lastOwner();
				throw error;
			}
		} else {
			await remove(basePrisma());
		}
		return ServiceResponse.success("Anggota berhasil dikeluarkan dari brand", null);
	}
}

export const memberService = new MemberService();
