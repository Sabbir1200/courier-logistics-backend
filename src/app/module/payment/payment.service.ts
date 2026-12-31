import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { Prisma } from "../../../generated/prisma/client";
import {
	PaymentStatus,
	Role,
	ShipmentStatus,
} from "../../../generated/prisma/enums";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { audit } from "../../utils/audit";
import { paginated, pagination } from "../../utils/pagination";
import { serializable } from "../../utils/transaction";
import type { Actor } from "../shipment/shipment.service";
import type {
	initiatePaymentSchema,
	paymentListSchema,
	webhookSchema,
} from "./payment.validation";

const PAID_EVENTS = new Set([
	"checkout.session.completed",
	"payment_intent.succeeded",
]);
const FAILED_EVENTS = new Set([
	"checkout.session.expired",
	"payment_intent.payment_failed",
]);

const money = (cents: number, currency: string) =>
	`${currency === "USD" ? "$" : `${currency} `}${(cents / 100).toFixed(2)}`;

const paymentSelect = {
	id: true,
	shipmentId: true,
	attempt: true,
	amountCents: true,
	currency: true,
	status: true,
	stripeSessionId: true,
	checkoutUrl: true,
	stripePaymentIntentId: true,
	paidAt: true,
	createdAt: true,
	updatedAt: true,
} as const;

async function markPaid(
	tx: Prisma.TransactionClient,
	payment: {
		id: string;
		shipmentId: string;
		attempt: number;
		status: PaymentStatus;
	},
	paymentIntentId?: string,
) {
	// Different event ids can refer to the same payment (e.g. checkout.session.completed
	// and payment_intent.succeeded). Keep the original paidAt timestamp.
	if (payment.status === PaymentStatus.PAID) return;

	await tx.payment.update({
		where: { id: payment.id },
		data: {
			status: PaymentStatus.PAID,
			paidAt: new Date(),
			...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
		},
	});

	// Older checkout sessions for the same shipment are no longer usable.
	if (payment.attempt > 1)
		await tx.payment.updateMany({
			where: {
				shipmentId: payment.shipmentId,
				status: PaymentStatus.PENDING,
				id: { not: payment.id },
			},
			data: { status: PaymentStatus.EXPIRED },
		});

	const shipment = await tx.shipment.findUnique({
		where: { id: payment.shipmentId },
	});
	if (!shipment || shipment.status !== ShipmentStatus.AWAITING_PAYMENT) return;

	await tx.shipment.update({
		where: { id: shipment.id },
		data: {
			status: ShipmentStatus.PICKUP_REQUESTED,
			version: { increment: 1 },
		},
	});
	await tx.shipmentEvent.create({
		data: {
			shipmentId: shipment.id,
			fromStatus: ShipmentStatus.AWAITING_PAYMENT,
			status: ShipmentStatus.PICKUP_REQUESTED,
			note: `Payment received (${money(shipment.amountCents, shipment.currency)}). Pickup requested.`,
		},
	});
	await tx.notification.create({
		data: {
			userId: shipment.customerId,
			message: `Payment received for ${shipment.trackingNumber}. Your pickup is now scheduled.`,
		},
	});
}

export const PaymentService = {
	initiate: (actor: Actor, data: z.infer<typeof initiatePaymentSchema>) =>
		serializable(async (tx) => {
			const shipment = await tx.shipment.findFirst({
				where: { id: data.shipmentId, deletedAt: null },
			});
			if (!shipment) throw new AppError(404, "Shipment not found");
			if (shipment.customerId !== actor.userId && actor.role !== Role.ADMIN)
				throw new AppError(403, "You can only pay for your own shipments");
			if (shipment.status !== ShipmentStatus.AWAITING_PAYMENT)
				throw new AppError(
					409,
					`Payment is not required while the shipment is ${shipment.status}`,
				);

			const pending = await tx.payment.findFirst({
				where: { shipmentId: shipment.id, status: PaymentStatus.PENDING },
				orderBy: { attempt: "desc" },
				select: paymentSelect,
			});
			if (pending) return pending;

			const last = await tx.payment.findFirst({
				where: { shipmentId: shipment.id },
				orderBy: { attempt: "desc" },
				select: { attempt: true },
			});
			const sessionId = `cs_${randomUUID().replaceAll("-", "")}`;
			const payment = await tx.payment.create({
				data: {
					shipmentId: shipment.id,
					attempt: (last?.attempt ?? 0) + 1,
					amountCents: shipment.amountCents,
					currency: shipment.currency,
					stripeSessionId: sessionId,
					checkoutUrl: `${config.payment_checkout_base_url}/${sessionId}`,
				},
				select: paymentSelect,
			});

			await tx.notification.create({
				data: {
					userId: shipment.customerId,
					message: `Checkout for ${shipment.trackingNumber} is ready: ${payment.checkoutUrl}`,
				},
			});
			await audit(
				tx,
				actor.userId,
				"PAYMENT_INITIATED",
				"Payment",
				payment.id,
				{
					shipmentId: shipment.id,
					attempt: payment.attempt,
				},
			);
			return payment;
		}),

	async webhook(payload: z.infer<typeof webhookSchema>) {
		try {
			return await serializable(async (tx) => {
				// The primary key on stripe_events is what makes replays safe.
				await tx.stripeEvent.create({
					data: { id: payload.id, type: payload.type },
				});

				const where: Prisma.PaymentWhereInput[] = [];
				if (payload.paymentId) where.push({ id: payload.paymentId });
				if (payload.sessionId)
					where.push({ stripeSessionId: payload.sessionId });
				if (payload.paymentIntentId)
					where.push({ stripePaymentIntentId: payload.paymentIntentId });

				if (!where.length)
					throw new AppError(
						400,
						"Webhook must reference paymentId, sessionId or paymentIntentId",
					);

				const payment = await tx.payment.findFirst({ where: { OR: where } });
				if (!payment)
					throw new AppError(404, "Payment not found for this event");

				if (PAID_EVENTS.has(payload.type)) {
					await markPaid(tx, payment, payload.paymentIntentId);
				} else if (FAILED_EVENTS.has(payload.type)) {
					if (payment.status === PaymentStatus.PENDING)
						await tx.payment.update({
							where: { id: payment.id },
							data: { status: PaymentStatus.FAILED },
						});
				} else {
					return { handled: false, event: payload.type };
				}

				return { handled: true, event: payload.type, paymentId: payment.id };
			});
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2002"
			)
				return { duplicate: true, event: payload.type };
			throw error;
		}
	},

	async getById(actor: Actor, id: string) {
		const payment = await prisma.payment.findUnique({
			where: { id },
			select: {
				...paymentSelect,
				shipment: {
					select: {
						id: true,
						trackingNumber: true,
						customerId: true,
						status: true,
					},
				},
			},
		});
		if (!payment) throw new AppError(404, "Payment not found");
		if (
			payment.shipment.customerId !== actor.userId &&
			actor.role !== Role.ADMIN
		)
			throw new AppError(403, "You cannot view this payment");
		return payment;
	},

	async listForShipment(
		actor: Actor,
		shipmentId: string,
		q: z.infer<typeof paymentListSchema>,
	) {
		const shipment = await prisma.shipment.findFirst({
			where: { id: shipmentId, deletedAt: null },
			select: { customerId: true },
		});
		if (!shipment) throw new AppError(404, "Shipment not found");
		if (shipment.customerId !== actor.userId && actor.role !== Role.ADMIN)
			throw new AppError(403, "You cannot view these payments");

		const where: Prisma.PaymentWhereInput = {
			shipmentId,
			...(q.status ? { status: q.status } : {}),
		};
		const [items, total] = await prisma.$transaction([
			prisma.payment.findMany({
				where,
				...pagination(q),
				orderBy: { attempt: q.sortOrder },
				select: paymentSelect,
			}),
			prisma.payment.count({ where }),
		]);
		return paginated(items, total, q);
	},
};
