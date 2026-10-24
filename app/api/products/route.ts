import { createHandler, requireAccess } from "@/server/http/handler";
import { MAX_PRODUCT_REQUEST_BYTES, parseVariantImages } from "@/server/modules/product/productImages";
import {
	CreateProductRequestSchema,
	GetAllProductsRequestSchema,
	type RequestQueryProductType,
} from "@/server/modules/product/productModel";
import { assertProductBrandRefs, productService } from "@/server/modules/product/productService";

export const GET = createHandler({ permission: "product.read", schema: GetAllProductsRequestSchema }, async ({ query }) =>
	productService.getAllProducts(query as unknown as RequestQueryProductType),
);

// Gambar varian: field file `variantImages[<index varian>]` (lihat productImages.ts).
export const POST = createHandler(
	{
		permission: "product.create",
		nestedBody: true,
		maxBodyBytes: MAX_PRODUCT_REQUEST_BYTES,
		guards: [assertProductBrandRefs],
		schema: CreateProductRequestSchema,
	},
	async (ctx) => {
		const parsedBody = CreateProductRequestSchema.shape.body.parse(ctx.body);
		const images = parseVariantImages(ctx.files, parsedBody.productVariants.length);
		if ("error" in images) return images.error;
		return productService.createProduct(parsedBody, images.images, requireAccess(ctx).brand);
	},
);
