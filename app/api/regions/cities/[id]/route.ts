import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { GetCityRequestSchema } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: GetCityRequestSchema }, async ({ params, query }) =>
	regionService.getCityByProvinceId(BigInt(params.id), query),
);
