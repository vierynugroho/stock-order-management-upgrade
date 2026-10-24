import { createHandler, requireAccess } from "@/server/http/handler";
import { MAX_PRODUCT_REQUEST_BYTES, parseVariantImages } from "@/server/modules/product/productImages";
import {
	DeleteProductRequestSchema,
	GetProductRequestSchema,
	UpdateProductRequestSchema,
} from "@/server/modules/product/productModel";
import { validateStock } from "@/server/http/validateStock";
import { assertProductBrandRefs, productService } from "@/server/modules/product/productService";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "product.read", schema: GetProductRequestSchema }, async ({ params }) =>
	productService.getDetailProduct(params.id),
);

export const PUT = createHandler<Params>(
	{
		permission: "product.update",
		nestedBody: true,
		maxBodyBytes: MAX_PRODUCT_REQUEST_BYTES,
		// Cek kepemilikan brand dulu: validateStock membaca varian dari body.
		guards: [assertProductBrandRefs, ({ body, access, params }) => validateStock(body, access, params.id)],
		schema: UpdateProductRequestSchema,
	},
	// Gambar varian: field file `variantImages[<index varian>]`, `productVariants[i].imageUrl = ""` mengosongkan,
	// `deletedVariantIds[]` menghapus varian (lihat productImages.ts).
	async (ctx) => {
		const parsedBody = UpdateProductRequestSchema.shape.body.parse(ctx.body);
		const images = parseVariantImages(ctx.files, parsedBody.productVariants?.length ?? 0);
		if ("error" in images) return images.error;
		return productService.updateProduct(parsedBody, ctx.params.id, images.images, requireAccess(ctx).brand);
	},
);

export const DELETE = createHandler<Params>(
	{ permission: "product.delete", schema: DeleteProductRequestSchema },
	async (ctx) => productService.deleteProduct(ctx.params.id, ctx.body, requireAccess(ctx).brand),
);
