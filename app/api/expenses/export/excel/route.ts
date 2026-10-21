import { createHandler, excelResponse } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { expenseService } from "@/server/modules/expenses/service";

export const GET = createHandler({ roles: ADMIN_ROLES }, async ({ query }) => {
	const { startDate, endDate, month, year, week } = query;

	const serviceResponse = await expenseService.exportExpenses({
		startDate: startDate as string,
		endDate: endDate as string,
		month: month as string,
		year: year as string,
		week: week as string,
	});
	return excelResponse(serviceResponse);
});
