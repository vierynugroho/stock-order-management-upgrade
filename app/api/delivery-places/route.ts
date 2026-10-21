import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { CreateDeliveryPlaceSchema } from "@/server/modules/delivery-place/model";
import { deliveryPlaceService } from "@/server/modules/delivery-place/service";

export const GET = createHandler({ roles: ADMIN_ROLES }, async () => deliveryPlaceService.getAll());

export const POST = createHandler({ roles: ADMIN_ROLES, schema: CreateDeliveryPlaceSchema }, async ({ body }) =>
	deliveryPlaceService.create(body),
);
