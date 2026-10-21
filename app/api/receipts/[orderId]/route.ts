import { createHandler } from "@/server/http/handler";
import { reportService } from "@/server/modules/receipt/service";

type Params = { orderId: string };

export const GET = createHandler<Params>({ permission: "receipt.view" }, async ({ params }) =>
	reportService.getReceipt({ order_id: params.orderId }),
);
