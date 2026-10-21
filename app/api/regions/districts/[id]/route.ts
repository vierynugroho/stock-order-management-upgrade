import { createHandler } from "@/server/http/handler";
import { GetDistrictRequestSchema } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

type Params = { id: string };

export const GET = createHandler<Params>({ auth: true, schema: GetDistrictRequestSchema }, async ({ params, query }) =>
	regionService.getDistrictByCityId(BigInt(params.id), query),
);
