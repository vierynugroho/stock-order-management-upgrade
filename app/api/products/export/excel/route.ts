import { createHandler, excelResponse } from "@/server/http/handler";
import { productService } from "@/server/modules/product/productService";

export const POST = createHandler({ permission: "product.export" }, async ({ query }) =>
	excelResponse(await productService.exportProducts(query)),
);
