import { createHandler } from "@/server/http/handler";
import { CreateSalesChannelRequestSchema } from "@/server/modules/sales-channel/salesChannelModel";
import { salesChannelService } from "@/server/modules/sales-channel/salesChannelService";

export const GET = createHandler({ permission: "sales-channel.read" }, async () => salesChannelService.getAllSalesChannel());

export const POST = createHandler({ permission: "sales-channel.create", schema: CreateSalesChannelRequestSchema }, async ({ body }) =>
	salesChannelService.createSalesChannel(body),
);
