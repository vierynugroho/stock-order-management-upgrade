import { createHandler } from "@/server/http/handler";
import { CreateOrderSchema, type OrderQueryType, OrderQuerySchema } from "@/server/modules/order/model";
import { assertOrderBrandRefs, orderService } from "@/server/modules/order/service";

export const GET = createHandler({ permission: "order.read", schema: OrderQuerySchema }, async ({ query }) =>
	orderService.getAll(query as OrderQueryType["query"]),
);

export const POST = createHandler({ permission: "order.create", guards: [assertOrderBrandRefs], schema: CreateOrderSchema }, async ({ body }) =>
	orderService.create(body),
);
