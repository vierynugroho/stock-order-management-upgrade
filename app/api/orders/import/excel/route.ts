import { createHandler, fileNotFound } from "@/server/http/handler";
import { orderService } from "@/server/modules/order/service";

export const POST = createHandler({ permission: "order.import" }, async ({ files }) => {
	const file = files.orders_data?.[0];
	if (!file) return fileNotFound();

	return orderService.importOrders(file.buffer);
});
