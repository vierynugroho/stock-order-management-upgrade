import { createHandler, excelResponse } from "@/server/http/handler";
import { customerService } from "@/server/modules/customer/customerService";

export const POST = createHandler({ permission: "customer.export" }, async ({ query }) =>
	excelResponse(await customerService.exportCustomers(query)),
);
