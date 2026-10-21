import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import {
	CreateProductRequestSchema,
	GetAllProductsRequestSchema,
	type RequestQueryProductType,
} from "@/server/modules/product/productModel";
import { productService } from "@/server/modules/product/productService";

export const GET = createHandler({ roles: ADMIN_ROLES, schema: GetAllProductsRequestSchema }, async ({ query }) =>
	productService.getAllProducts(query as unknown as RequestQueryProductType),
);

export const POST = createHandler(
	{ roles: ADMIN_ROLES, nestedBody: true, schema: CreateProductRequestSchema },
	async ({ body, files }) => {
		const parsedBody = CreateProductRequestSchema.shape.body.parse(body);
		return productService.createProduct(parsedBody, files.images ?? []);
	},
);
