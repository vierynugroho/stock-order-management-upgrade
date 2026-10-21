import { createHandler } from "@/server/http/handler";
import { AddBrandAdminRequestSchema, parseAddBrandAdminInput } from "@/server/modules/platform/model";
import { platformService } from "@/server/modules/platform/service";

export const POST = createHandler<{ id: string }>(
	{ platformAdmin: true, schema: AddBrandAdminRequestSchema },
	async (ctx) => platformService.addBrandAdmin(ctx.params.id, parseAddBrandAdminInput(ctx.body)),
);
