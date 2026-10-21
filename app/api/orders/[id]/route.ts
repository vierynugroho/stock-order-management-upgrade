import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { OrderParamsSchema, UpdateOrderSchema } from "@/server/modules/order/model";
import { orderService } from "@/server/modules/order/service";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: OrderParamsSchema }, async ({ params }) =>
	orderService.getOne(params.id),
);

export const PUT = createHandler<Params>({ roles: ADMIN_ROLES, schema: UpdateOrderSchema }, async ({ params, body }) =>
	orderService.update(params.id, body),
);

export const DELETE = createHandler<Params>({ roles: ADMIN_ROLES, schema: OrderParamsSchema }, async ({ params }) =>
	orderService.delete(params.id),
);
