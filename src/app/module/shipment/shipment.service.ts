import type { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client";
import {
	Role,
	type ServiceType,
	ShipmentStatus,
	UserStatus,
} from "../../../generated/prisma/enums";
import { deleteImageByUrl, uploadImageBuffer } from "../../lib/cloudinary";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { audit } from "../../utils/audit";
import { type Page, paginated, pagination } from "../../utils/pagination";
import { serializable } from "../../utils/transaction";
import {
	CANCELLABLE_STATUSES,
	COURIER_STATUSES,
	canTransition,
	computeAmountCents,
	courierEarningCents,
	EDITABLE_STATUSES,
	generateTrackingNumber,
	MAX_DELIVERY_ATTEMPTS,
} from "./shipment.logic";
import type {
	assignCourierSchema,
	cancelShipmentSchema,
	createShipmentSchema,
	shipmentListSchema,
	shipmentSearchSchema,
	updateShipmentSchema,
	updateStatusSchema,
} from "./shipment.validation";

export type Actor = { userId: string; role: Role };

const STAFF_STATUSES: ShipmentStatus[] = [
	ShipmentStatus.PICKED_UP,
	ShipmentStatus.AT_ORIGIN_HUB,
	ShipmentStatus.IN_TRANSIT,
	ShipmentStatus.AT_DESTINATION_HUB,
	ShipmentStatus.OUT_FOR_DELIVERY,
	ShipmentStatus.DELIVERY_FAILED,
	ShipmentStatus.RETURN_IN_TRANSIT,
];

const STATUS_MESSAGES: Partial<Record<ShipmentStatus, string>> = {
	PICKUP_REQUESTED: "Pickup scheduled for your shipment.",
	COURIER_ASSIGNED: "A courier has been assigned to your shipment.",
	PICKED_UP: "Your parcel has been picked up.",
	AT_ORIGIN_HUB: "Your parcel reached the origin hub.",
	IN_TRANSIT: "Your parcel is in transit between hubs.",
	AT_DESTINATION_HUB: "Your parcel reached the destination hub.",
	OUT_FOR_DELIVERY: "Your parcel is out for delivery today.",
	DELIVERY_FAILED: "Delivery failed. We will retry shortly.",
	DELIVERED: "Your parcel has been delivered.",
	RETURN_IN_TRANSIT: "Your parcel is being returned to sender.",
	RETURNED: "Your parcel has been returned to sender.",
	CANCELLED: "Your shipment has been cancelled.",
};

const partySelect = { id: true, name: true, email: true, phone: true } as const;

const hubSelect = {
	id: true,
	code: true,
	name: true,
	address: true,
	zone: { select: { id: true, code: true, name: true } },
} as const;

const detailInclude = {
	customer: { select: partySelect },
	courier: { select: partySelect },
	originHub: { select: hubSelect },
	destinationHub: { select: hubSelect },
	events: {
		orderBy: { createdAt: "asc" },
		include: { actor: { select: partySelect } },
	},
	transfers: { orderBy: { createdAt: "asc" } },
	payments: {
		orderBy: { attempt: "desc" },
		select: {
			id: true,
			attempt: true,
			amountCents: true,
			currency: true,
			status: true,
			checkoutUrl: true,
			paidAt: true,
			createdAt: true,
		},
	},
} satisfies Prisma.ShipmentInclude;

const summaryInclude = {
	customer: { select: { id: true, name: true } },
	courier: { select: { id: true, name: true } },
	originHub: { select: { id: true, code: true, name: true } },
	destinationHub: { select: { id: true, code: true, name: true } },
} satisfies Prisma.ShipmentInclude;

/** Restricts what a caller may see/act on based on role. */
const scopeWhere = (actor: Actor): Prisma.ShipmentWhereInput => {
	if (actor.role === Role.ADMIN) return {};
	if (actor.role === Role.COURIER) return { courierId: actor.userId };
	return { customerId: actor.userId };
};

async function loadHubs(
	tx: Prisma.TransactionClient,
	originHubId: string,
	destinationHubId: string,
) {
	if (originHubId === destinationHubId)
		throw new AppError(400, "Origin and destination hub cannot be the same");
	// Interactive transactions share a single connection, so queries must be
	// awaited sequentially (Promise.all pipelines on the same pg client).
	const origin = await tx.hub.findFirst({
		where: { id: originHubId, deletedAt: null },
	});
	const destination = await tx.hub.findFirst({
		where: { id: destinationHubId, deletedAt: null },
	});
	if (!origin) throw new AppError(404, "Origin hub not found");
	if (!destination) throw new AppError(404, "Destination hub not found");
	return { origin, destination };
}

async function quote(
	tx: Prisma.TransactionClient,
	input: {
		originHubId: string;
		destinationHubId: string;
		weightGrams: number;
		serviceType: ServiceType;
	},
) {
	const { origin, destination } = await loadHubs(
		tx,
		input.originHubId,
		input.destinationHubId,
	);
	const rule = await tx.pricingRule.findUnique({
		where: { serviceType: input.serviceType },
	});
	if (!rule)
		throw new AppError(
			409,
			`No pricing rule configured for ${input.serviceType}`,
		);
	return computeAmountCents(
		rule,
		input.weightGrams,
		origin.zoneId !== destination.zoneId,
	);
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const ShipmentService = {
	create: (actorId: string, data: z.infer<typeof createShipmentSchema>) =>
		serializable(async (tx) => {
			const amountCents = await quote(tx, data);

			let trackingNumber = generateTrackingNumber();
			for (let i = 0; i < 5; i++) {
				const taken = await tx.shipment.findUnique({
					where: { trackingNumber },
					select: { id: true },
				});
				if (!taken) break;
				trackingNumber = generateTrackingNumber();
			}

			const shipment = await tx.shipment.create({
				data: {
					...data,
					customerId: actorId,
					trackingNumber,
					amountCents,
					status: ShipmentStatus.AWAITING_PAYMENT,
				},
				include: detailInclude,
			});

			await tx.shipmentEvent.create({
				data: {
					shipmentId: shipment.id,
					actorId,
					status: ShipmentStatus.AWAITING_PAYMENT,
					note: `Shipment created. Amount due: ${money(amountCents)}.`,
				},
			});
			await tx.notification.create({
				data: {
					userId: actorId,
					message: `Shipment ${trackingNumber} created. Please pay ${money(amountCents)} to schedule pickup.`,
				},
			});
			return shipment;
		}),

	async list(actor: Actor, q: z.infer<typeof shipmentListSchema>) {
		const where: Prisma.ShipmentWhereInput = {
			deletedAt: null,
			...scopeWhere(actor),
			...(q.status ? { status: q.status } : {}),
			...(q.serviceType ? { serviceType: q.serviceType } : {}),
			...(q.originHubId ? { originHubId: q.originHubId } : {}),
			...(q.destinationHubId ? { destinationHubId: q.destinationHubId } : {}),
			...(q.courierId && actor.role === Role.ADMIN
				? { courierId: q.courierId }
				: {}),
			...(q.q
				? {
						OR: [
							{ trackingNumber: { contains: q.q, mode: "insensitive" } },
							{ recipientName: { contains: q.q, mode: "insensitive" } },
							{ recipientPhone: { contains: q.q, mode: "insensitive" } },
							{ senderName: { contains: q.q, mode: "insensitive" } },
							{ senderPhone: { contains: q.q, mode: "insensitive" } },
						],
					}
				: {}),
		};
		const [items, total] = await prisma.$transaction([
			prisma.shipment.findMany({
				where,
				...pagination(q),
				orderBy: { createdAt: q.sortOrder },
				include: summaryInclude,
			}),
			prisma.shipment.count({ where }),
		]);
		return paginated(items, total, q);
	},

	async search(actor: Actor, q: z.infer<typeof shipmentSearchSchema>) {
		return ShipmentService.list(actor, q);
	},

	async myAssigned(courierId: string, q: Page & { status?: ShipmentStatus }) {
		const where: Prisma.ShipmentWhereInput = {
			deletedAt: null,
			courierId,
			...(q.status ? { status: q.status } : {}),
		};
		const [items, total] = await prisma.$transaction([
			prisma.shipment.findMany({
				where,
				...pagination(q),
				orderBy: { createdAt: q.sortOrder },
				include: summaryInclude,
			}),
			prisma.shipment.count({ where }),
		]);
		return paginated(items, total, q);
	},

	async getById(actor: Actor, id: string) {
		const shipment = await prisma.shipment.findFirst({
			where: { id, deletedAt: null, ...scopeWhere(actor) },
			include: detailInclude,
		});
		if (!shipment) throw new AppError(404, "Shipment not found");
		return shipment;
	},

	update: (
		actor: Actor,
		id: string,
		data: z.infer<typeof updateShipmentSchema>,
	) =>
		serializable(async (tx) => {
			const shipment = await tx.shipment.findFirst({
				where: { id, deletedAt: null },
			});
			if (!shipment) throw new AppError(404, "Shipment not found");
			if (shipment.customerId !== actor.userId && actor.role !== Role.ADMIN)
				throw new AppError(403, "You can only update your own shipments");
			if (!EDITABLE_STATUSES.includes(shipment.status))
				throw new AppError(
					409,
					`Shipment cannot be updated while it is ${shipment.status}`,
				);

			const next = {
				originHubId: data.originHubId ?? shipment.originHubId,
				destinationHubId: data.destinationHubId ?? shipment.destinationHubId,
				weightGrams: data.weightGrams ?? shipment.weightGrams,
				serviceType: data.serviceType ?? shipment.serviceType,
			};
			const repriced =
				next.originHubId !== shipment.originHubId ||
				next.destinationHubId !== shipment.destinationHubId ||
				next.weightGrams !== shipment.weightGrams ||
				next.serviceType !== shipment.serviceType;

			const amountCents = repriced
				? await quote(tx, next)
				: shipment.amountCents;

			const updated = await tx.shipment.update({
				where: { id },
				data: { ...data, amountCents, version: { increment: 1 } },
				include: detailInclude,
			});
			await audit(tx, actor.userId, "SHIPMENT_UPDATED", "Shipment", id, {
				repriced,
				amountCents,
			});
			return updated;
		}),

	softDelete: (actor: Actor, id: string) =>
		serializable(async (tx) => {
			const shipment = await tx.shipment.findFirst({
				where: { id, deletedAt: null },
			});
			if (!shipment) throw new AppError(404, "Shipment not found");
			if (shipment.customerId !== actor.userId && actor.role !== Role.ADMIN)
				throw new AppError(403, "You can only delete your own shipments");
			if (STAFF_STATUSES.includes(shipment.status))
				throw new AppError(
					409,
					`Shipment in ${shipment.status} cannot be deleted; cancel or finish it first`,
				);

			const deleted = await tx.shipment.update({
				where: { id },
				data: { deletedAt: new Date() },
				include: summaryInclude,
			});
			await audit(tx, actor.userId, "SHIPMENT_DELETED", "Shipment", id, {
				status: shipment.status,
			});
			return deleted;
		}),

	assign: (
		actor: Actor,
		id: string,
		data: z.infer<typeof assignCourierSchema>,
	) =>
		serializable(async (tx) => {
			const shipment = await tx.shipment.findFirst({
				where: { id, deletedAt: null },
			});
			if (!shipment) throw new AppError(404, "Shipment not found");
			const assignable: ShipmentStatus[] = [
				ShipmentStatus.PICKUP_REQUESTED,
				ShipmentStatus.COURIER_ASSIGNED,
			];
			if (!assignable.includes(shipment.status))
				throw new AppError(
					409,
					`Courier can only be assigned when the shipment is PICKUP_REQUESTED or COURIER_ASSIGNED (current: ${shipment.status})`,
				);

			const courier = await tx.user.findFirst({
				where: { id: data.courierId, deletedAt: null, isDeleted: false },
				select: { id: true, name: true, role: true, status: true },
			});
			if (!courier) throw new AppError(404, "Courier not found");
			if (courier.role !== Role.COURIER)
				throw new AppError(400, "Selected user is not a courier");
			if (courier.status !== UserStatus.ACTIVE)
				throw new AppError(400, "Selected courier is not active");

			const updated = await tx.shipment.update({
				where: { id },
				data: {
					courierId: courier.id,
					status: ShipmentStatus.COURIER_ASSIGNED,
					version: { increment: 1 },
				},
				include: detailInclude,
			});

			await tx.shipmentEvent.create({
				data: {
					shipmentId: id,
					actorId: actor.userId,
					fromStatus: shipment.status,
					status: ShipmentStatus.COURIER_ASSIGNED,
					note: `Courier ${courier.name} assigned.`,
				},
			});
			await tx.notification.createMany({
				data: [
					{
						userId: shipment.customerId,
						message: `Courier ${courier.name} has been assigned to ${shipment.trackingNumber}.`,
					},
					{
						userId: courier.id,
						message: `You have been assigned to deliver ${shipment.trackingNumber}.`,
					},
				],
			});
			await audit(tx, actor.userId, "SHIPMENT_ASSIGNED", "Shipment", id, {
				courierId: courier.id,
			});
			return updated;
		}),

	updateStatus: (
		actor: Actor,
		id: string,
		data: z.infer<typeof updateStatusSchema>,
	) =>
		serializable(async (tx) => {
			const shipment = await tx.shipment.findFirst({
				where: { id, deletedAt: null },
			});
			if (!shipment) throw new AppError(404, "Shipment not found");

			if (actor.role === Role.CUSTOMER)
				throw new AppError(403, "Customers cannot change shipment status");
			if (actor.role === Role.COURIER) {
				if (shipment.courierId !== actor.userId)
					throw new AppError(403, "This shipment is not assigned to you");
				if (!COURIER_STATUSES.includes(data.status))
					throw new AppError(403, `Couriers cannot set status ${data.status}`);
			}
			if (!canTransition(shipment.status, data.status))
				throw new AppError(
					409,
					`Invalid status transition: ${shipment.status} -> ${data.status}`,
				);

			const attempted = data.status === ShipmentStatus.DELIVERY_FAILED;
			const deliveryAttempts = attempted
				? shipment.deliveryAttempts + 1
				: shipment.deliveryAttempts;
			if (attempted && deliveryAttempts > MAX_DELIVERY_ATTEMPTS)
				throw new AppError(
					409,
					`Maximum delivery attempts (${MAX_DELIVERY_ATTEMPTS}) reached; return the parcel`,
				);

			const updated = await tx.shipment.update({
				where: { id },
				data: {
					status: data.status,
					deliveryAttempts,
					version: { increment: 1 },
				},
				include: detailInclude,
			});

			await tx.shipmentEvent.create({
				data: {
					shipmentId: id,
					actorId: actor.userId,
					fromStatus: shipment.status,
					status: data.status,
					note: data.note,
				},
			});

			await ShipmentService.syncLogisticsRecords(tx, updated, actor);

			const message = STATUS_MESSAGES[data.status];
			if (message)
				await tx.notification.create({
					data: {
						userId: shipment.customerId,
						message: `${shipment.trackingNumber}: ${message}`,
					},
				});

			await audit(tx, actor.userId, "SHIPMENT_STATUS_CHANGED", "Shipment", id, {
				from: shipment.status,
				to: data.status,
			});
			return updated;
		}),

	/** Uploads a delivery proof photo as a shipment timeline event. */
	uploadDeliveryProof: async (
		actor: Actor,
		id: string,
		file: Express.Multer.File,
	) => {
		const assertAuthorized = (shipment: {
			courierId: string | null;
			status: ShipmentStatus;
		}) => {
			if (actor.role !== Role.COURIER)
				throw new AppError(
					403,
					"Only the assigned courier can upload delivery proof",
				);
			if (shipment.courierId !== actor.userId)
				throw new AppError(403, "This shipment is not assigned to you");
			if (
				shipment.status !== ShipmentStatus.OUT_FOR_DELIVERY &&
				shipment.status !== ShipmentStatus.DELIVERED
			)
				throw new AppError(
					409,
					`Delivery proof can only be uploaded when the shipment is OUT_FOR_DELIVERY or DELIVERED (current: ${shipment.status})`,
				);
		};

		const shipment = await prisma.shipment.findFirst({
			where: { id, deletedAt: null },
		});
		if (!shipment) throw new AppError(404, "Shipment not found");
		assertAuthorized(shipment);

		// Keep the external upload outside the DB transaction.
		const uploaded = await uploadImageBuffer(file.buffer, {
			folder: "courier/delivery-proofs",
		});

		try {
			return await serializable(async (tx) => {
				const current = await tx.shipment.findFirst({
					where: { id, deletedAt: null },
				});
				if (!current) throw new AppError(404, "Shipment not found");
				assertAuthorized(current);

				await tx.shipmentEvent.create({
					data: {
						shipmentId: id,
						actorId: actor.userId,
						fromStatus: current.status,
						status: current.status,
						note: `Delivery proof: ${uploaded.secure_url}`,
					},
				});
				await audit(
					tx,
					actor.userId,
					"DELIVERY_PROOF_UPLOADED",
					"Shipment",
					id,
					{ url: uploaded.secure_url },
				);
				return tx.shipment.findUniqueOrThrow({
					where: { id },
					include: detailInclude,
				});
			});
		} catch (error) {
			await deleteImageByUrl(uploaded.secure_url);
			throw error;
		}
	},

	cancel: (
		actor: Actor,
		id: string,
		data: z.infer<typeof cancelShipmentSchema>,
	) =>
		serializable(async (tx) => {
			const shipment = await tx.shipment.findFirst({
				where: { id, deletedAt: null },
			});
			if (!shipment) throw new AppError(404, "Shipment not found");
			if (shipment.customerId !== actor.userId && actor.role !== Role.ADMIN)
				throw new AppError(403, "You can only cancel your own shipments");
			if (!CANCELLABLE_STATUSES.includes(shipment.status))
				throw new AppError(
					409,
					`Shipment cannot be cancelled once it is ${shipment.status}`,
				);

			const updated = await tx.shipment.update({
				where: { id },
				data: { status: ShipmentStatus.CANCELLED, version: { increment: 1 } },
				include: detailInclude,
			});
			await tx.shipmentEvent.create({
				data: {
					shipmentId: id,
					actorId: actor.userId,
					fromStatus: shipment.status,
					status: ShipmentStatus.CANCELLED,
					note:
						data.note ??
						"Cancelled by " +
							(actor.role === Role.ADMIN ? "admin" : "customer"),
				},
			});
			await tx.notification.create({
				data: {
					userId: shipment.customerId,
					message: `${shipment.trackingNumber} has been cancelled.`,
				},
			});
			await audit(tx, actor.userId, "SHIPMENT_CANCELLED", "Shipment", id, {
				from: shipment.status,
			});
			return updated;
		}),

	/** Side effects of a status change: hub transfers and courier earnings. */
	async syncLogisticsRecords(
		tx: Prisma.TransactionClient,
		shipment: {
			id: string;
			status: ShipmentStatus;
			courierId: string | null;
			amountCents: number;
			originHubId: string;
			destinationHubId: string;
		},
		actor: Actor,
	) {
		if (shipment.status === ShipmentStatus.IN_TRANSIT) {
			await tx.hubTransfer.create({
				data: {
					shipmentId: shipment.id,
					fromHubId: shipment.originHubId,
					toHubId: shipment.destinationHubId,
					courierId: shipment.courierId,
					departedAt: new Date(),
					note: "Departed origin hub",
				},
			});
			return;
		}
		if (shipment.status === ShipmentStatus.AT_DESTINATION_HUB) {
			await tx.hubTransfer.updateMany({
				where: { shipmentId: shipment.id, arrivedAt: null },
				data: { arrivedAt: new Date() },
			});
			return;
		}
		if (shipment.status === ShipmentStatus.DELIVERED && shipment.courierId) {
			await tx.courierEarning.upsert({
				where: { shipmentId: shipment.id },
				create: {
					shipmentId: shipment.id,
					courierId: shipment.courierId,
					amountCents: courierEarningCents(shipment.amountCents),
				},
				update: {},
			});
			await tx.notification.create({
				data: {
					userId: shipment.courierId,
					message: `Delivery confirmed. Earning of ${money(courierEarningCents(shipment.amountCents))} added to your account.`,
				},
			});
			await audit(
				tx,
				actor.userId,
				"COURIER_EARNING_CREATED",
				"Shipment",
				shipment.id,
				{
					amountCents: courierEarningCents(shipment.amountCents),
				},
			);
		}
	},
};
