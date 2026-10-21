import { createHandler } from "@/server/http/handler";
import { reportService } from "@/server/modules/report/service";

export const GET = createHandler({ permission: "report.products-sold.view" }, async ({ query }) => {
	const { startDate, endDate, month, year, week } = query;

	return reportService.summaryProductsSold({
		startDate: startDate as string,
		endDate: endDate as string,
		month: month as string,
		year: year as string,
		week: week as string,
	});
});
