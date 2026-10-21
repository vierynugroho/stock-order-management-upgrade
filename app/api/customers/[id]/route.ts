import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import {
	DeleteCustomerRequestSchema,
	GetCustomerRequestSchema,
	UpdateCustomerRequestSchema,
} from "@/server/modules/customer/customerModel";
import { customerService } from "@/server/modules/customer/customerService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: GetCustomerRequestSchema }, async ({ params }) =>
	customerService.getDetailCustomer(params.id),
);

export const PUT = createHandler<Params>(
	{ roles: ADMIN_ROLES, schema: UpdateCustomerRequestSchema },
	async ({ params, body }) => customerService.updateCustomer(params.id, body),
);

export const DELETE = createHandler<Params>(
	{ roles: ADMIN_ROLES, schema: DeleteCustomerRequestSchema },
	async ({ params, body }) => customerService.deleteCustomer(params.id, body),
);
