import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { OrderParamsSchema } from "@/server/modules/order/model";
import { orderService } from "@/server/modules/order/service";

type Params = { id: string };

export const PATCH = createHandler<Params>({ roles: ADMIN_ROLES, schema: OrderParamsSchema }, async ({ params }) =>
	orderService.cancelOrders(params.id),
);
