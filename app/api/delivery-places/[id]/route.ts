import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { DeliveryPlaceParamsSchema, UpdateDeliveryPlaceSchema } from "@/server/modules/delivery-place/model";
import { deliveryPlaceService } from "@/server/modules/delivery-place/service";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: DeliveryPlaceParamsSchema }, async ({ params }) =>
	deliveryPlaceService.getOne(params.id),
);

export const PUT = createHandler<Params>({ roles: ADMIN_ROLES, schema: UpdateDeliveryPlaceSchema }, async ({ params, body }) =>
	deliveryPlaceService.update(params.id, body),
);

export const DELETE = createHandler<Params>({ roles: ADMIN_ROLES, schema: DeliveryPlaceParamsSchema }, async ({ params }) =>
	deliveryPlaceService.delete(params.id),
);
