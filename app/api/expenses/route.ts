import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { CreateExpensesSchema } from "@/server/modules/expenses/model";
import { expenseService } from "@/server/modules/expenses/service";

export const GET = createHandler({ roles: ADMIN_ROLES }, async ({ query }) => {
	const { startDate, endDate, month, year, week, keyword } = query;

	return expenseService.getAllExpenses({
		startDate: startDate as string,
		endDate: endDate as string,
		month: month as string,
		year: year as string,
		week: week as string,
		keyword: keyword as string,
	});
});

export const POST = createHandler({ roles: ADMIN_ROLES, schema: CreateExpensesSchema }, async ({ body }) =>
	expenseService.createExpense(body),
);
