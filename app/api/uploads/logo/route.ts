import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { createHandler, missingPermission } from "@/server/http/handler";
import { MAX_LOGO_BYTES, uploadService } from "@/server/modules/upload/service";
import { StatusCodes } from "http-status-codes";

// Batas body multipart (file + header form): di atas ini 413 sebelum body dibaca; file > 2 MB di bawah batas ini → 400.
const MAX_REQUEST_BYTES = MAX_LOGO_BYTES + 64 * 1024;

const noActiveBrand = () => ServiceResponse.failure("Brand aktif belum dipilih", null, StatusCodes.FORBIDDEN);

/**
 * Upload logo (multipart, field `file`, PNG/JPEG/WEBP). Brand aktif + `shop.manage` → logo brand (`brands/<brandId>/…`);
 * platform admin di mode Global (token tanpa brand) → logo aplikasi (`app/…`). Token yang menunjuk brand tetapi tidak
 * valid lagi (brand nonaktif / bukan anggota) → 403, tidak pernah jatuh ke prefix global. Respons `{ url }` untuk
 * disimpan lewat PATCH /api/shop atau PATCH /api/app-settings.
 */
export const POST = createHandler({ auth: true, maxBodyBytes: MAX_REQUEST_BYTES }, async (ctx) => {
	let prefix: string;
	if (ctx.access) {
		if (!ctx.access.permissions.includes("shop.manage")) return missingPermission("shop.manage");
		prefix = `brands/${ctx.access.brand.id}`;
	} else if (ctx.user?.isPlatformAdmin && !ctx.user.activeBrandId) {
		prefix = "app";
	} else {
		return noActiveBrand();
	}
	return uploadService.uploadLogo(prefix, ctx.files.file?.[0]);
});
