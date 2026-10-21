import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { GetProvinceRequestSchema, type RequestQueryProvinceType } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

export const GET = createHandler({ roles: ADMIN_ROLES, schema: GetProvinceRequestSchema }, async ({ query }) =>
	regionService.getAllProvince(query as RequestQueryProvinceType),
);
