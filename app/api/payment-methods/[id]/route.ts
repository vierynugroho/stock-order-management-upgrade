import { createHandler } from "@/server/http/handler";
import { DeletePaymentMethodRequestShema, GetPaymentMethodRequestShema, UpdatePaymentMethodRequestSchema } from "@/server/modules/payment-method/paymentMethodModel";
import { paymentMethodService } from "@/server/modules/payment-method/paymentMethodService";

type Params = { id: string };

export const GET = createHandler<Params>({ permission: "payment-method.read", schema: GetPaymentMethodRequestShema }, async ({ params }) =>
	paymentMethodService.getDetailPayment(params.id),
);

export const PUT = createHandler<Params>({ permission: "payment-method.update", schema: UpdatePaymentMethodRequestSchema }, async ({ params, body }) =>
	paymentMethodService.updatePayment(params.id, body),
);

export const DELETE = createHandler<Params>({ permission: "payment-method.delete", schema: DeletePaymentMethodRequestShema }, async ({ params }) =>
	paymentMethodService.deletePayment(params.id),
);
