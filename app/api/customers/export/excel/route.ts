import { createHandler, excelResponse } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { customerService } from "@/server/modules/customer/customerService";

export const POST = createHandler({ roles: ADMIN_ROLES }, async ({ query }) =>
	excelResponse(await customerService.exportCustomers(query)),
);
