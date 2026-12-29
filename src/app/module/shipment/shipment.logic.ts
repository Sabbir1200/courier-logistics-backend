import { ShipmentStatus } from "../../../generated/prisma/enums";

export const terminalStatuses: ShipmentStatus[] = [
	ShipmentStatus.DELIVERED,
	ShipmentStatus.RETURNED,
	ShipmentStatus.CANCELLED,
];

/** Legal forward transitions of the shipment state machine. */
export const TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
	[ShipmentStatus.AWAITING_PAYMENT]: [
		ShipmentStatus.PICKUP_REQUESTED,
		ShipmentStatus.CANCELLED,
	],
	[ShipmentStatus.PICKUP_REQUESTED]: [
		ShipmentStatus.COURIER_ASSIGNED,
		ShipmentStatus.CANCELLED,
	],
	[ShipmentStatus.COURIER_ASSIGNED]: [
		ShipmentStatus.PICKED_UP,
		ShipmentStatus.PICKUP_REQUESTED,
		ShipmentStatus.CANCELLED,
	],
	[ShipmentStatus.PICKED_UP]: [ShipmentStatus.AT_ORIGIN_HUB],
	[ShipmentStatus.AT_ORIGIN_HUB]: [ShipmentStatus.IN_TRANSIT],
	[ShipmentStatus.IN_TRANSIT]: [ShipmentStatus.AT_DESTINATION_HUB],
	[ShipmentStatus.AT_DESTINATION_HUB]: [ShipmentStatus.OUT_FOR_DELIVERY],
	[ShipmentStatus.OUT_FOR_DELIVERY]: [
		ShipmentStatus.DELIVERED,
		ShipmentStatus.DELIVERY_FAILED,
	],
	[ShipmentStatus.DELIVERY_FAILED]: [
		ShipmentStatus.OUT_FOR_DELIVERY,
		ShipmentStatus.RETURN_IN_TRANSIT,
	],
	[ShipmentStatus.RETURN_IN_TRANSIT]: [ShipmentStatus.RETURNED],
	[ShipmentStatus.DELIVERED]: [],
	[ShipmentStatus.RETURNED]: [],
	[ShipmentStatus.CANCELLED]: [],
};

/** Statuses a courier is allowed to set on a shipment assigned to them. */
export const COURIER_STATUSES: ShipmentStatus[] = [
	ShipmentStatus.PICKED_UP,
	ShipmentStatus.AT_ORIGIN_HUB,
	ShipmentStatus.IN_TRANSIT,
	ShipmentStatus.AT_DESTINATION_HUB,
	ShipmentStatus.OUT_FOR_DELIVERY,
	ShipmentStatus.DELIVERY_FAILED,
	ShipmentStatus.DELIVERED,
	ShipmentStatus.RETURN_IN_TRANSIT,
	ShipmentStatus.RETURNED,
];

/** Customer can cancel only before the parcel has been picked up. */
export const CANCELLABLE_STATUSES: ShipmentStatus[] = [
	ShipmentStatus.AWAITING_PAYMENT,
	ShipmentStatus.PICKUP_REQUESTED,
	ShipmentStatus.COURIER_ASSIGNED,
];

/** Statuses where the shipment details may still be edited. */
export const EDITABLE_STATUSES: ShipmentStatus[] = [
	ShipmentStatus.AWAITING_PAYMENT,
];

export const MAX_DELIVERY_ATTEMPTS = 3;

/** Share of the shipment amount paid to the courier on delivery (percent). */
export const COURIER_SHARE_PERCENT = 80;

export const canTransition = (
	from: ShipmentStatus,
	to: ShipmentStatus,
): boolean => TRANSITIONS[from]?.includes(to) ?? false;

/** Chargeable weight is rounded up to the next whole kilogram (minimum 1 kg). */
export const chargeableKg = (weightGrams: number): number =>
	Math.max(1, Math.ceil(weightGrams / 1000));

export const computeAmountCents = (
	rule: { baseCents: number; perKgCents: number; crossZoneCents: number },
	weightGrams: number,
	crossZone: boolean,
): number =>
	rule.baseCents +
	rule.perKgCents * chargeableKg(weightGrams) +
	(crossZone ? rule.crossZoneCents : 0);

export const courierEarningCents = (amountCents: number): number =>
	Math.floor((amountCents * COURIER_SHARE_PERCENT) / 100);

export const generateTrackingNumber = (now = new Date()): string => {
	const date = now.toISOString().slice(0, 10).replaceAll("-", "");
	const random = Math.random().toString(36).slice(2, 8).toUpperCase();
	return `CL-${date}-${random}`;
};
