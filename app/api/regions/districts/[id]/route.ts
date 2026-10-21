import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { GetDistrictRequestSchema } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: GetDistrictRequestSchema }, async ({ params, query }) =>
	regionService.getDistrictByCityId(BigInt(params.id), query),
);
