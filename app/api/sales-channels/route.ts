import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { CreateSalesChannelRequestSchema } from "@/server/modules/sales-channel/salesChannelModel";
import { salesChannelService } from "@/server/modules/sales-channel/salesChannelService";

export const GET = createHandler({ roles: ADMIN_ROLES }, async () => salesChannelService.getAllSalesChannel());

export const POST = createHandler({ roles: ADMIN_ROLES, schema: CreateSalesChannelRequestSchema }, async ({ body }) =>
	salesChannelService.createSalesChannel(body),
);
