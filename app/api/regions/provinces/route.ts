import { createHandler } from "@/server/http/handler";
import { GetProvinceRequestSchema, type RequestQueryProvinceType } from "@/server/modules/region/regionModel";
import { regionService } from "@/server/modules/region/regionService";

export const GET = createHandler({ auth: true, schema: GetProvinceRequestSchema }, async ({ query }) =>
	regionService.getAllProvince(query as RequestQueryProvinceType),
);
