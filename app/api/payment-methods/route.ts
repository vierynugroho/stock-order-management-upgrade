import { createHandler } from "@/server/http/handler";
import { ADMIN_ROLES } from "@/server/http/roles";
import { CreatePaymentMethodRequestSchema } from "@/server/modules/payment-method/paymentMethodModel";
import { paymentMethodService } from "@/server/modules/payment-method/paymentMethodService";

export const GET = createHandler({ roles: ADMIN_ROLES }, async () => paymentMethodService.getAllPayments());

export const POST = createHandler({ roles: ADMIN_ROLES, schema: CreatePaymentMethodRequestSchema }, async ({ body }) =>
	paymentMethodService.createPayment(body),
);
