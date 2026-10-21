import { createHandler, excelResponse } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { productService } from "@/server/modules/product/productService";

export const POST = createHandler({ roles: ADMIN_ROLES }, async ({ query }) =>
	excelResponse(await productService.exportProducts(query)),
);
