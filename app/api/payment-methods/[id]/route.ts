import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { DeletePaymentMethodRequestShema, GetPaymentMethodRequestShema, UpdatePaymentMethodRequestSchema } from "@/server/modules/payment-method/paymentMethodModel";
import { paymentMethodService } from "@/server/modules/payment-method/paymentMethodService";

type Params = { id: string };

export const GET = createHandler<Params>({ roles: ADMIN_ROLES, schema: GetPaymentMethodRequestShema }, async ({ params }) =>
	paymentMethodService.getDetailPayment(params.id),
);

export const PUT = createHandler<Params>({ roles: ADMIN_ROLES, schema: UpdatePaymentMethodRequestSchema }, async ({ params, body }) =>
	paymentMethodService.updatePayment(params.id, body),
);

export const DELETE = createHandler<Params>({ roles: ADMIN_ROLES, schema: DeletePaymentMethodRequestShema }, async ({ params }) =>
	paymentMethodService.deletePayment(params.id),
);
