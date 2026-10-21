import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { ExpenseParamsSchema, UpdateExpensesSchema } from "@/server/modules/expenses/model";
import { expenseService } from "@/server/modules/expenses/service";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: ExpenseParamsSchema }, async ({ params }) =>
	expenseService.getExpenseDetail(params.id),
);

export const PUT = createHandler<Params>({ roles: ADMIN_ROLES, schema: UpdateExpensesSchema }, async ({ params, body }) =>
	expenseService.updateExpense(params.id, body),
);

export const DELETE = createHandler<Params>({ roles: ADMIN_ROLES, schema: ExpenseParamsSchema }, async ({ params }) =>
	expenseService.deleteExpense(params.id),
);
