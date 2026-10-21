import { createHandler, fileNotFound } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { customerService } from "@/server/modules/customer/customerService";

export const POST = createHandler({ roles: ADMIN_ROLES }, async ({ files }) => {
	const file = files.customers_data?.[0];
	if (!file) return fileNotFound();

	return customerService.importCustomers(file.buffer);
});
