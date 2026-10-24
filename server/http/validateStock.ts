import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { UUID_RE } from "@/server/common/utils/commonValidation";
import { prismaClient } from "@/server/config/prisma";
import type { BrandAccess } from "@/server/rbac/access";
import { asList, asRecord } from "./brandRefs";
import { missingPermission } from "./handler";
import { StatusCodes } from "http-status-codes";

/**
 * Guard update produk: mengubah stok varian yang SUDAH ADA (`productVariants[].id` terisi) butuh
 * `product.stock-increase` bila stok naik dan `product.stock-decrease` bila turun. Varian baru (tanpa id) bebas
 * menentukan stok awal (cukup `product.update`). Dijalankan setelah `assertProductBrandRefs`, jadi id varian sudah
 * dipastikan milik brand aktif. Stok yang tidak berupa angka dibiarkan untuk ditolak validasi schema.
 */
export const validateStock = async (
	body: Record<string, unknown>,
	access: BrandAccess | null,
): Promise<ServiceResponse<unknown> | null> => {
	const variants = asList(asRecord(body).productVariants).map(asRecord);
	const existing = variants.filter((v) => typeof v.id === "string" && v.id !== "");
	if (existing.length === 0) return null;

	const canIncrease = access?.permissions.includes("product.stock-increase") ?? false;
	const canDecrease = access?.permissions.includes("product.stock-decrease") ?? false;
	if (canIncrease && canDecrease) return null;

	const found = await prismaClient().productVariant.findMany({
		where: { id: { in: existing.map((v) => v.id as string).filter((id) => UUID_RE.test(id)) } },
		select: { id: true, stock: true },
	});
	const stockById = new Map(found.map((v) => [v.id, v.stock]));

	for (const variant of existing) {
		const id = variant.id as string;
		if (!stockById.has(id)) {
			return ServiceResponse.failure("Variant not found", { variant_id: id }, StatusCodes.NOT_FOUND);
		}
		if (variant.stock === undefined || variant.stock === null || variant.stock === "") continue;
		const requested = Number(variant.stock);
		if (Number.isNaN(requested)) continue;
		const current = stockById.get(id) ?? 0;
		if (requested > current && !canIncrease) return missingPermission("product.stock-increase");
		if (requested < current && !canDecrease) return missingPermission("product.stock-decrease");
	}
	return null;
};
