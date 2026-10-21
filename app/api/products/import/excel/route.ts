import { createHandler, fileNotFound } from "@/server/http/handler";
import { productService } from "@/server/modules/product/productService";

export const POST = createHandler({ permission: "product.import" }, async ({ files }) => {
	const file = files.products_data?.[0];
	if (!file) return fileNotFound();

	return productService.importProducts(file.buffer);
});
