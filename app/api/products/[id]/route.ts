import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import {
	DeleteProductRequestSchema,
	GetProductRequestSchema,
	UpdateProductRequestSchema,
} from "@/server/modules/product/productModel";
import { validateStock } from "@/server/http/validateStock";
import { productService } from "@/server/modules/product/productService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: GetProductRequestSchema }, async ({ params }) =>
	productService.getDetailProduct(params.id),
);

export const PUT = createHandler<Params>(
	{
		roles: ADMIN_ROLES,
		nestedBody: true,
		guards: [({ body, access }) => validateStock(body, access)],
		schema: UpdateProductRequestSchema,
	},
	async ({ params, body, files }) => {
		const parsedBody = UpdateProductRequestSchema.shape.body.parse(body);
		return productService.updateProduct(parsedBody, params.id, files.images ?? []);
	},
);

export const DELETE = createHandler<Params>(
	{ roles: ADMIN_ROLES, schema: DeleteProductRequestSchema },
	async ({ params, body }) => productService.deleteProduct(params.id, body),
);
