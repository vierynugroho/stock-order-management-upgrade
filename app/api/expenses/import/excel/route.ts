import { createHandler, fileNotFound } from "@/server/http/handler";
import { expenseService } from "@/server/modules/expenses/service";

export const POST = createHandler({ permission: "expense.import" }, async ({ files }) => {
	const file = files.expenses_data?.[0];
	if (!file) return fileNotFound();

	return expenseService.importExpenses(file.buffer);
});
