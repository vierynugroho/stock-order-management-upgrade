import { createHandler } from "@/server/http/handler";
import { CreateBrandRequestSchema, parseCreateBrandInput } from "@/server/modules/platform/model";
import { platformService } from "@/server/modules/platform/service";

export const GET = createHandler({ platformAdmin: true }, async () => platformService.listBrands());

export const POST = createHandler({ platformAdmin: true, schema: CreateBrandRequestSchema }, async (ctx) =>
	platformService.createBrand(parseCreateBrandInput(ctx.body)),
);
