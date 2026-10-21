import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { CreateOrderSchema, type OrderQueryType, OrderQuerySchema } from "@/server/modules/order/model";
import { orderService } from "@/server/modules/order/service";

export const GET = createHandler({ roles: ADMIN_ROLES, schema: OrderQuerySchema }, async ({ query }) =>
	orderService.getAll(query as OrderQueryType["query"]),
);

export const POST = createHandler({ roles: ADMIN_ROLES, schema: CreateOrderSchema }, async ({ body }) =>
	orderService.create(body),
);
