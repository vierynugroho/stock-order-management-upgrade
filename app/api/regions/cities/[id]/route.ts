import { createHandler } from "@/server/http/handler";
import { GetCityRequestSchema } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

type Params = { id: string };

export const GET = createHandler<Params>({ auth: true, schema: GetCityRequestSchema }, async ({ params, query }) =>
	regionService.getCityByProvinceId(BigInt(params.id), query),
);
