import { z } from "zod";
import { PaymentStatus } from "../../../generated/prisma/enums";
import { paginationSchema } from "../../utils/pagination";
import { optionalEnum } from "../../utils/validation";

export const initiatePaymentSchema = z.object({
	shipmentId: z.string().trim().min(1, "shipmentId is required"),
});

export const paymentListSchema = paginationSchema.extend({
	status: optionalEnum(z.enum(PaymentStatus)),
});

/** Subset of the Stripe webhook payload the service actually reads. */
export const webhookSchema = z.object({
	id: z.string().trim().min(1, "Event id is required"),
	type: z.string().trim().min(1, "Event type is required"),
	sessionId: z.string().trim().min(1).optional(),
	paymentIntentId: z.string().trim().min(1).optional(),
	paymentId: z.string().trim().min(1).optional(),
});
