import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { basePrisma } from "@/server/config/prisma";
import { type AuthUser, signToken } from "@/server/http/auth";
import { type BrandAccess, listBrands, resolveAccess } from "@/server/rbac/access";
import { SUPERADMIN_ROLE_LABEL } from "@/server/rbac/catalog";
import { effectiveBranding } from "@/server/modules/app-settings/service";
import bcrypt from "bcrypt";
import { StatusCodes } from "http-status-codes";
import type { LoginType, UpdateProfileType } from "./model";

class AuthService {
	public async login(data: LoginType["body"]) {
		try {
			const user = await basePrisma().user.findUnique({
				where: { email: data.email },
				select: { id: true, email: true, fullname: true, password: true, isPlatformAdmin: true },
			});

			if (!user?.password || !(await bcrypt.compare(data.password, user.password))) {
				return ServiceResponse.failure("Email atau password salah", null, StatusCodes.UNAUTHORIZED);
			}

			const brands = await listBrands(user);
			// Platform admin selalu mulai di mode Global (tanpa brand). User biasa: satu brand → langsung aktif; lebih
			// dari satu (atau nol) → frontend menampilkan pemilih brand.
			const activeBrandId = !user.isPlatformAdmin && brands.length === 1 ? brands[0].id : null;
			const token = signToken({ id: user.id, activeBrandId });

			return ServiceResponse.success("Login berhasil", { token, brands }, StatusCodes.OK);
		} catch (error) {
			console.error(error);
			return ServiceResponse.failure("Terjadi kesalahan saat login", null, StatusCodes.INTERNAL_SERVER_ERROR);
		}
	}

	/**
	 * Terbitkan token baru dengan brand aktif `brandId`; hanya anggota brand atau platform admin. `null` = kembali ke
	 * mode Global (token tanpa brand), hanya untuk platform admin.
	 */
	public async switchBrand(user: AuthUser, brandId: string | null) {
		if (brandId === null) {
			if (!user.isPlatformAdmin) {
				return ServiceResponse.failure("Forbidden - hanya platform admin", null, StatusCodes.FORBIDDEN);
			}
			return ServiceResponse.success("Berhasil masuk mode Global", { token: signToken({ id: user.id, activeBrandId: null }) });
		}
		const access = await resolveAccess(user, brandId);
		if (!access) {
			return ServiceResponse.failure("Forbidden - bukan anggota brand ini", null, StatusCodes.FORBIDDEN);
		}
		const token = signToken({ id: user.id, activeBrandId: access.brand.id });
		return ServiceResponse.success("Berhasil berpindah brand", { token }, StatusCodes.OK);
	}

	public async getCurrentUser(authUser: AuthUser, access: BrandAccess | null) {
		const [user, brands, branding] = await Promise.all([
			basePrisma().user.findUnique({
				where: { id: authUser.id },
				select: { id: true, email: true, fullname: true, phoneNumber: true, isPlatformAdmin: true },
			}),
			listBrands(authUser),
			effectiveBranding(access?.brand.id ?? null),
		]);

		if (!user) {
			return ServiceResponse.failure("User tidak ditemukan", null, StatusCodes.NOT_FOUND);
		}

		return ServiceResponse.success(
			"Berhasil mendapatkan data user",
			{
				id: user.id,
				email: user.email as string,
				fullname: user.fullname as string,
				phoneNumber: user.phoneNumber,
				isPlatformAdmin: user.isPlatformAdmin,
				platformRole: user.isPlatformAdmin ? SUPERADMIN_ROLE_LABEL : null,
				role: access?.role?.name ?? null,
				permissions: access?.permissions ?? [],
				activeBrand: access?.brand ?? null,
				// "global" = tanpa brand aktif (Superadmin di mode Global; user biasa yang belum memilih brand).
				mode: (access ? "brand" : "global") as "brand" | "global",
				branding,
				brands,
			},
			StatusCodes.OK,
		);
	}

	public async updateUser(userId: string, updateData: UpdateProfileType["body"], roleName: string | null) {
		try {
			const updatedUserData: {
				fullname?: string;
				email?: string;
				password?: string;
				phoneNumber?: string;
			} = {
				// Hanya field profil yang boleh diubah; field lain di body (mis. isPlatformAdmin, role) diabaikan.
				fullname: updateData.fullname,
				email: updateData.email,
				phoneNumber: updateData.phoneNumber,
			};

			if (updateData.password) {
				if (!updateData.confirmPassword) {
					return ServiceResponse.failure("Konfirmasi password harus diisi", null, StatusCodes.BAD_REQUEST);
				}

				if (updateData.password !== updateData.confirmPassword) {
					return ServiceResponse.failure("Password dan konfirmasi password tidak sama", null, StatusCodes.BAD_REQUEST);
				}

				const hashedPassword = await bcrypt.hash(updateData.password, 10);
				updatedUserData.password = hashedPassword;
			}

			const user = await basePrisma().user.update({
				where: { id: userId },
				data: updatedUserData,
				select: {
					id: true,
					email: true,
					fullname: true,
					phoneNumber: true,
				},
			});

			return ServiceResponse.success(
				"Berhasil mengupdate data user",
				{
					id: user.id,
					email: user.email as string,
					phoneNumber: user.phoneNumber as string,
					fullname: user.fullname as string,
					role: roleName,
				},
				StatusCodes.OK,
			);
		} catch (error) {
			return ServiceResponse.failure(
				"Terjadi kesalahan saat mengupdate data user",
				null,
				StatusCodes.INTERNAL_SERVER_ERROR,
			);
		}
	}
}

export const authService = new AuthService();
