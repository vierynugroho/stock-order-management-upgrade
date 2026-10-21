import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { DeleteCustomerRequestSchema, UpdateCustomerRequestSchema } from "@/server/modules/customer/customerModel";
import { GetSalesChannelRequestSchema } from "@/server/modules/sales-channel/salesChannelModel";
import { salesChannelService } from "@/server/modules/sales-channel/salesChannelService";

type Params = { id: string };

export const GET = createHandler<Params>(
	{ roles: ADMIN_ROLES, schema: GetSalesChannelRequestSchema },
	async ({ params }) => salesChannelService.getDetailSalesChannel(params.id),
);

// Sama seperti router Express: PUT/DELETE divalidasi dengan schema customer.
export const PUT = createHandler<Params>(
	{ roles: ADMIN_ROLES, schema: UpdateCustomerRequestSchema },
	async ({ params, body }) => salesChannelService.updateSalesChannel(params.id, body),
);

export const DELETE = createHandler<Params>(
	{ roles: ADMIN_ROLES, schema: DeleteCustomerRequestSchema },
	async ({ params }) => salesChannelService.deleteSalesChannel(params.id),
);
