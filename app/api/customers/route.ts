import { createHandler } from "@/server/http/handler";
import { CreateCustomerRequestSchema, GetAllCustomerRequestSchema } from "@/server/modules/customer/customerModel";
import { customerService } from "@/server/modules/customer/customerService";

export const GET = createHandler({ permission: "customer.read", schema: GetAllCustomerRequestSchema }, async ({ query }) =>
	customerService.getAllCustomers(query),
);

export const POST = createHandler({ permission: "customer.create", schema: CreateCustomerRequestSchema }, async ({ body }) =>
	customerService.createCustomer(body),
);
