import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { createHandler, missingPermission } from "@/server/http/handler";
import { MAX_LOGO_BYTES, uploadService } from "@/server/modules/upload/service";
import { StatusCodes } from "http-status-codes";

// Batas kasar body multipart (file + header form) agar request raksasa ditolak sebelum dibaca.
const MAX_REQUEST_BYTES = MAX_LOGO_BYTES + 64 * 1024;

/**
 * Upload logo (multipart, field `file`). Brand aktif + `shop.manage` → logo brand (`brands/<brandId>/…`); platform
 * admin di mode Global (tanpa brand) → logo aplikasi (`app/…`). Respons `{ url }` untuk disimpan lewat PATCH /api/shop
 * atau PATCH /api/app-settings.
 */
export const POST = createHandler({ auth: true }, async (ctx) => {
	const length = Number(ctx.req.headers.get("content-length") ?? 0);
	if (length > MAX_REQUEST_BYTES) {
		return ServiceResponse.failure("Ukuran logo maksimal 2 MB", null, StatusCodes.BAD_REQUEST);
	}

	let prefix: string;
	if (ctx.access) {
		if (!ctx.access.permissions.includes("shop.manage")) return missingPermission("shop.manage");
		prefix = `brands/${ctx.access.brand.id}`;
	} else if (ctx.user?.isPlatformAdmin) {
		prefix = "app";
	} else {
		return ServiceResponse.failure("Brand aktif belum dipilih", null, StatusCodes.FORBIDDEN);
	}
	return uploadService.uploadLogo(prefix, ctx.files.file?.[0]);
});
