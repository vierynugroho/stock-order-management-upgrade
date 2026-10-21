import { createHandler } from "@/server/http/handler";
import { CreatePaymentMethodRequestSchema } from "@/server/modules/payment-method/paymentMethodModel";
import { paymentMethodService } from "@/server/modules/payment-method/paymentMethodService";

export const GET = createHandler({ permission: "payment-method.read" }, async () => paymentMethodService.getAllPayments());

export const POST = createHandler({ permission: "payment-method.create", schema: CreatePaymentMethodRequestSchema }, async ({ body }) =>
	paymentMethodService.createPayment(body),
);
