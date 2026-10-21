import { createHandler } from "@/server/http/handler";
import { OrderParamsSchema } from "@/server/modules/order/model";
import { orderService } from "@/server/modules/order/service";

type Params = { id: string };

export const PATCH = createHandler<Params>({ permission: "order.cancel", schema: OrderParamsSchema }, async ({ params }) =>
	orderService.cancelOrders(params.id),
);
