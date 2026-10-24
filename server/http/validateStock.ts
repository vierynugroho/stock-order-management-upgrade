import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { UUID_RE } from "@/server/common/utils/commonValidation";
import { prismaClient } from "@/server/config/prisma";
import type { BrandAccess } from "@/server/rbac/access";
import { StatusCodes } from "http-status-codes";
import { BRAND_REF_NOT_FOUND, asList, asRecord } from "./brandRefs";
import { missingPermission } from "./handler";

/**
 * Stok seperti yang akan ditulis service (schema memakai `z.coerce.number()`): hanya number / string angka. Nilai
 * kosong (null, "", spasi) atau bukan angka → `null` (ditolak), karena koersi akan mengubahnya menjadi 0 / NaN.
 */
const coerceStock = (value: unknown): number | null => {
	if (typeof value === "number") return Number.isFinite(value) ? value : null;
	if (typeof value !== "string" || value.trim() === "") return null;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
};

/**
 * Guard update produk untuk varian yang SUDAH ADA (`productVariants[].id` terisi), dijalankan setelah
 * `assertProductBrandRefs`:
 * - varian harus milik produk `productId` (bukan sekadar brand aktif) → selain itu 404;
 * - stok wajib angka (null / "" / bukan angka → 400);
 * - stok naik butuh `product.stock-increase`, turun butuh `product.stock-decrease` (403).
 * Varian baru (tanpa id) bebas menentukan stok awal (cukup `product.update`). Varian di `deletedVariantIds` juga harus
 * milik produk ini (404), dan menghapus varian yang masih berstok sama dengan menurunkan stok → `product.stock-decrease`.
 */
export const validateStock = async (
	body: Record<string, unknown>,
	access: BrandAccess | null,
	productId: string,
): Promise<ServiceResponse<unknown> | null> => {
	const variants = asList(asRecord(body).productVariants).map(asRecord);
	const existing = variants.filter((v) => typeof v.id === "string" && v.id !== "");
	const deleted = asList(asRecord(body).deletedVariantIds).filter((id): id is string => typeof id === "string");
	if (existing.length === 0 && deleted.length === 0) return null;

	const found = await prismaClient().productVariant.findMany({
		where: {
			id: { in: [...existing.map((v) => v.id as string), ...deleted].filter((id) => UUID_RE.test(id)) },
			productId: UUID_RE.test(productId) ? productId : undefined,
		},
		select: { id: true, stock: true, productId: true },
	});
	const stockById = new Map(found.filter((v) => v.productId === productId).map((v) => [v.id, v.stock]));

	const canIncrease = access?.permissions.includes("product.stock-increase") ?? false;
	const canDecrease = access?.permissions.includes("product.stock-decrease") ?? false;

	for (const id of deleted) {
		if (!stockById.has(id)) return ServiceResponse.failure(BRAND_REF_NOT_FOUND, null, StatusCodes.NOT_FOUND);
		if ((stockById.get(id) ?? 0) > 0 && !canDecrease) return missingPermission("product.stock-decrease");
	}

	for (const variant of existing) {
		const id = variant.id as string;
		if (!stockById.has(id)) return ServiceResponse.failure(BRAND_REF_NOT_FOUND, null, StatusCodes.NOT_FOUND);
		const requested = coerceStock(variant.stock);
		if (requested === null) {
			return ServiceResponse.failure("Stok varian harus berupa angka", { variant_id: id }, StatusCodes.BAD_REQUEST);
		}
		const current = stockById.get(id) ?? 0;
		if (requested > current && !canIncrease) return missingPermission("product.stock-increase");
		if (requested < current && !canDecrease) return missingPermission("product.stock-decrease");
	}
	return null;
};
