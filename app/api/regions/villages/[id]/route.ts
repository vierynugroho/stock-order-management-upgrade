import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { GetVillageRequestSchema } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: GetVillageRequestSchema }, async ({ params, query }) =>
	regionService.getVillageByDistrictId(BigInt(params.id), query),
);
