import { createHandler, excelResponse } from "@/server/http/handler";
import { expenseService } from "@/server/modules/expenses/service";

export const GET = createHandler({ permission: "expense.export" }, async ({ query }) => {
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
