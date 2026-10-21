import { createHandler, fileNotFound } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { expenseService } from "@/server/modules/expenses/service";

export const POST = createHandler({ roles: ADMIN_ROLES }, async ({ files }) => {
	const file = files.expenses_data?.[0];
	if (!file) return fileNotFound();

	return expenseService.importExpenses(file.buffer);
});
