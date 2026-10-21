import { createHandler } from "@/server/http/handler";
import {
	DeleteCustomerRequestSchema,
	GetCustomerRequestSchema,
	UpdateCustomerRequestSchema,
} from "@/server/modules/customer/customerModel";
import { customerService } from "@/server/modules/customer/customerService";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "customer.read", schema: GetCustomerRequestSchema }, async ({ params }) =>
	customerService.getDetailCustomer(params.id),
);

export const PUT = createHandler<Params>(
	{ permission: "customer.update", schema: UpdateCustomerRequestSchema },
	async ({ params, body }) => customerService.updateCustomer(params.id, body),
);

export const DELETE = createHandler<Params>(
	{ permission: "customer.delete", schema: DeleteCustomerRequestSchema },
	async ({ params, body }) => customerService.deleteCustomer(params.id, body),
);
