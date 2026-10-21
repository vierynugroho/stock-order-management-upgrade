import { ServiceResponse } from "@/server/common/models/serviceResponse";
import type { UpdateProductType } from "@/server/modules/product/productModel";
import { prismaClient } from "@/server/config/prisma";
import type { BrandAccess } from "@/server/rbac/access";
import { StatusCodes } from "http-status-codes";

// Port dari middleware validateStock. Semantik lama "role ADMIN tidak boleh menaikkan stok" menjadi
// "user tanpa permission shop.manage tidak boleh menaikkan stok" (Brand Admin punya, Admin tidak).
export const validateStock = async (
	body: Record<string, unknown>,
	access: BrandAccess | null,
): Promise<ServiceResponse<unknown> | null> => {
	try {
		const { productVariants } = body as UpdateProductType;

		if (!access?.permissions.includes("shop.manage")) {
			const ids = productVariants?.map((v) => v.id);
			const foundVariants = await prismaClient().productVariant.findMany({
				where: { id: { in: ids } },
			});
			const variantMap = new Map(foundVariants.map((v) => [v.id, v]));

			for (const variant of productVariants ?? []) {
				const foundVariant = variantMap.get(variant.id);

				if (!foundVariant) {
					return ServiceResponse.failure("Variant not found", { variant_id: variant.id }, StatusCodes.NOT_FOUND);
				}

				if (foundVariant?.stock !== null && foundVariant?.stock > variant.stock) {
					return ServiceResponse.failure(
						"Insufficient stock",
						{
							variant_id: variant.id,
							available_stock: foundVariant.stock,
							requested_stock: variant.stock,
						},
						StatusCodes.BAD_REQUEST,
					);
				}
			}
		}

		return null;
	} catch (error) {
		return ServiceResponse.failure(
			"An error occurred while validating stock",
			String(error),
			StatusCodes.INTERNAL_SERVER_ERROR,
		);
	}
};
