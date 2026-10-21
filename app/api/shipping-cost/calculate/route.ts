import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { ShippingCostParamsSchema } from "@/server/modules/shipping-cost/model";
import { shippingCostService } from "@/server/modules/shipping-cost/service";

export const GET = createHandler({ roles: ADMIN_ROLES, schema: ShippingCostParamsSchema }, async ({ query }) => {
	const { shipper_destination_id, receiver_destination_id, weight, item_value, cod } = query;
	return shippingCostService.checkShippingCost(
		Number(shipper_destination_id),
		Number(receiver_destination_id),
		Number(weight),
		Number(item_value),
		cod as string,
	);
});
