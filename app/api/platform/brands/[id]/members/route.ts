import { createHandler } from "@/server/http/handler";
import { AddBrandOwnerRequestSchema, parseAddOwnerInput } from "@/server/modules/platform/model";
import { platformService } from "@/server/modules/platform/service";

export const POST = createHandler<{ id: string }>(
	{ platformAdmin: true, schema: AddBrandOwnerRequestSchema },
	async (ctx) => platformService.addOwner(ctx.params.id, parseAddOwnerInput(ctx.body)),
);
