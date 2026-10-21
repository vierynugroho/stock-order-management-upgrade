import { createHandler, excelResponse } from "@/server/http/handler";
import { orderService } from "@/server/modules/order/service";

export const GET = createHandler({ permission: "order.export" }, async ({ query }) => {
	const { startDate, endDate, month, year, week } = query;

	const serviceResponse = await orderService.exportOrders({
		startDate: startDate as string,
		endDate: endDate as string,
		month: month as string,
		year: year as string,
		week: week as string,
	});
	return excelResponse(serviceResponse);
});
