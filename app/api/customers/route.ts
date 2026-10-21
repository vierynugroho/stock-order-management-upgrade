import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { CreateCustomerRequestSchema, GetAllCustomerRequestSchema } from "@/server/modules/customer/customerModel";
import { customerService } from "@/server/modules/customer/customerService";

export const GET = createHandler({ roles: ADMIN_ROLES, schema: GetAllCustomerRequestSchema }, async ({ query }) =>
	customerService.getAllCustomers(query),
);

export const POST = createHandler({ roles: ADMIN_ROLES, schema: CreateCustomerRequestSchema }, async ({ body }) =>
	customerService.createCustomer(body),
);
