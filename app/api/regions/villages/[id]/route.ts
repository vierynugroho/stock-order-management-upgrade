import { createHandler } from "@/server/http/handler";
import { GetVillageRequestSchema } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

type Params = { id: string };

export const GET = createHandler<Params>({ auth: true, schema: GetVillageRequestSchema }, async ({ params, query }) =>
	regionService.getVillageByDistrictId(BigInt(params.id), query),
);
