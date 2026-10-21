import { createHandler } from "@/server/http/handler";
import { DeliveryPlaceParamsSchema, UpdateDeliveryPlaceSchema } from "@/server/modules/delivery-place/model";
import { deliveryPlaceService } from "@/server/modules/delivery-place/service";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "delivery-place.read", schema: DeliveryPlaceParamsSchema }, async ({ params }) =>
	deliveryPlaceService.getOne(params.id),
);

export const PUT = createHandler<Params>({ permission: "delivery-place.update", schema: UpdateDeliveryPlaceSchema }, async ({ params, body }) =>
	deliveryPlaceService.update(params.id, body),
);

export const DELETE = createHandler<Params>({ permission: "delivery-place.delete", schema: DeliveryPlaceParamsSchema }, async ({ params }) =>
	deliveryPlaceService.delete(params.id),
);
