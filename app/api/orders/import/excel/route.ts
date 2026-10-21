import { createHandler, fileNotFound } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { orderService } from "@/server/modules/order/service";

export const POST = createHandler({ roles: ADMIN_ROLES }, async ({ files }) => {
	const file = files.orders_data?.[0];
	if (!file) return fileNotFound();

	return orderService.importOrders(file.buffer);
});
