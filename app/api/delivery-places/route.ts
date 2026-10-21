import { createHandler } from "@/server/http/handler";
import { CreateDeliveryPlaceSchema } from "@/server/modules/delivery-place/model";
import { deliveryPlaceService } from "@/server/modules/delivery-place/service";

export const GET = createHandler({ permission: "delivery-place.read" }, async () => deliveryPlaceService.getAll());

export const POST = createHandler({ permission: "delivery-place.create", schema: CreateDeliveryPlaceSchema }, async ({ body }) =>
	deliveryPlaceService.create(body),
);
