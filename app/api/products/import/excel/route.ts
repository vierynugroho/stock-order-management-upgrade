import { createHandler, fileNotFound } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { productService } from "@/server/modules/product/productService";

export const POST = createHandler({ roles: ADMIN_ROLES }, async ({ files }) => {
	const file = files.products_data?.[0];
	if (!file) return fileNotFound();

	return productService.importProducts(file.buffer);
});
