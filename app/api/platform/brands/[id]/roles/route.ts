import { createHandler } from "@/server/http/handler";
import { BrandRolesRequestSchema } from "@/server/modules/platform/model";
import { platformService } from "@/server/modules/platform/service";

export const GET = createHandler<{ id: string }>(
	{ platformAdmin: true, schema: BrandRolesRequestSchema },
	async (ctx) => platformService.listBrandRoles(ctx.params.id),
);
