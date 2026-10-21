import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { reportService } from "@/server/modules/report/service";

export const GET = createHandler({ roles: ADMIN_ROLES }, async ({ query }) => {
	const { startDate, endDate, month, year, week } = query;

	return reportService.summaryPaymentsTransactions({
		startDate: startDate as string,
		endDate: endDate as string,
		month: month as string,
		year: year as string,
		week: week as string,
	});
});
