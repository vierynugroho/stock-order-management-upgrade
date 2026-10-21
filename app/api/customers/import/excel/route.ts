import { createHandler, fileNotFound } from "@/server/http/handler";
import { customerService } from "@/server/modules/customer/customerService";

export const POST = createHandler({ permission: "customer.import" }, async ({ files }) => {
	const file = files.customers_data?.[0];
	if (!file) return fileNotFound();

	return customerService.importCustomers(file.buffer);
});
