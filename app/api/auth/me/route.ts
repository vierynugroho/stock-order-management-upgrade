import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { createHandler } from "@/server/http/handler";
import { authService } from "@/server/modules/auth/service";
import { StatusCodes } from "http-status-codes";

// Tanpa schema (sama seperti sebelumnya; form profil bisa mengirim phoneNumber kosong) — service hanya
// menyalin field profil. Cukup login; izin auth.update-profile hanya dicek bila ada brand aktif (user tanpa brand tetap bisa ubah profil).
export const PATCH = createHandler(
	{
		auth: true,
		guards: [
			async ({ access }) =>
				access && !access.permissions.includes("auth.update-profile")
					? ServiceResponse.failure("Forbidden - tidak memiliki izin auth.update-profile", null, StatusCodes.FORBIDDEN)
					: null,
		],
	},
	async ({ user, body, access }) => authService.updateUser(user?.id as string, body, access?.role?.name ?? null),
);
