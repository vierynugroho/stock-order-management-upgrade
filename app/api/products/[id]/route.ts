import { createHandler } from "@/server/http/handler";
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
		// Cek kepemilikan brand dulu: validateStock membaca varian dari body.
		guards: [assertProductBrandRefs, ({ body, access, params }) => validateStock(body, access, params.id)],
		schema: UpdateProductRequestSchema,
	},
	async ({ params, body, files }) => {
		const parsedBody = UpdateProductRequestSchema.shape.body.parse(body);
		return productService.updateProduct(parsedBody, params.id, files.images ?? []);
	},
);

export const DELETE = createHandler<Params>(
	{ permission: "product.delete", schema: DeleteProductRequestSchema },
	async ({ params, body }) => productService.deleteProduct(params.id, body),
);
