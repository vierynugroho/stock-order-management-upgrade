import { createHandler } from "@/server/http/handler";
import { OrderParamsSchema, UpdateOrderSchema } from "@/server/modules/order/model";
import { assertOrderBrandRefs, orderService } from "@/server/modules/order/service";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "order.read", schema: OrderParamsSchema }, async ({ params }) =>
	orderService.getOne(params.id),
);

export const PUT = createHandler<Params>({ permission: "order.update", guards: [assertOrderBrandRefs], schema: UpdateOrderSchema }, async ({ params, body }) =>
	orderService.update(params.id, body),
);

export const DELETE = createHandler<Params>({ permission: "order.delete", schema: OrderParamsSchema }, async ({ params }) =>
	orderService.delete(params.id),
);
