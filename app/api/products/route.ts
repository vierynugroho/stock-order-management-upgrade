import { createHandler } from "@/server/http/handler";
import {
	CreateProductRequestSchema,
	GetAllProductsRequestSchema,
	type RequestQueryProductType,
} from "@/server/modules/product/productModel";
import { assertProductBrandRefs, productService } from "@/server/modules/product/productService";

export const GET = createHandler({ permission: "product.read", schema: GetAllProductsRequestSchema }, async ({ query }) =>
	productService.getAllProducts(query as unknown as RequestQueryProductType),
);

export const POST = createHandler(
	{ permission: "product.create", nestedBody: true, guards: [assertProductBrandRefs], schema: CreateProductRequestSchema },
	async ({ body, files }) => {
		const parsedBody = CreateProductRequestSchema.shape.body.parse(body);
		return productService.createProduct(parsedBody, files.images ?? []);
	},
);
