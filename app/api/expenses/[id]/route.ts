import { createHandler } from "@/server/http/handler";
import { ExpenseParamsSchema, UpdateExpensesSchema } from "@/server/modules/expenses/model";
import { expenseService } from "@/server/modules/expenses/service";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "expense.read", schema: ExpenseParamsSchema }, async ({ params }) =>
	expenseService.getExpenseDetail(params.id),
);

export const PUT = createHandler<Params>({ permission: "expense.update", schema: UpdateExpensesSchema }, async ({ params, body }) =>
	expenseService.updateExpense(params.id, body),
);

export const DELETE = createHandler<Params>({ permission: "expense.delete", schema: ExpenseParamsSchema }, async ({ params }) =>
	expenseService.deleteExpense(params.id),
);
