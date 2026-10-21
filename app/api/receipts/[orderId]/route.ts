import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { reportService } from "@/server/modules/receipt/service";

type Params = { orderId: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES }, async ({ params }) =>
	reportService.getReceipt({ order_id: params.orderId }),
);
