import { z } from "zod";
import { ServiceType, ShipmentStatus } from "../../../generated/prisma/enums";
import { paginationSchema } from "../../utils/pagination";
import { optionalEnum, optionalString } from "../../utils/validation";

const phone = z
	.string()
	.trim()
	.regex(/^\+?[0-9\s-]{6,20}$/, "Invalid phone number");

const address = z.string().trim().min(5, "Address is too short").max(300);
const personName = z.string().trim().min(2, "Name is too short").max(120);

export const createShipmentSchema = z.object({
	originHubId: z.string().trim().min(1, "Origin hub is required"),
	destinationHubId: z.string().trim().min(1, "Destination hub is required"),
	senderName: personName,
	senderPhone: phone,
	pickupAddress: address,
	recipientName: personName,
	recipientPhone: phone,
	deliveryAddress: address,
	description: z.string().trim().max(1000).default(""),
	weightGrams: z
		.number()
		.int("Weight must be an integer number of grams")
		.min(1, "Weight must be greater than 0")
		.max(100_000, "Weight cannot exceed 100 kg"),
	serviceType: z.enum(ServiceType).default(ServiceType.STANDARD),
	pickupAt: z.coerce
		.date()
		.refine((d) => d.getTime() > Date.now() - 60 * 60 * 1000, {
			message: "Pickup time must not be in the past",
		}),
});

export const updateShipmentSchema = z
	.object({
		originHubId: z.string().trim().min(1),
		destinationHubId: z.string().trim().min(1),
		senderName: personName,
		senderPhone: phone,
		pickupAddress: address,
		recipientName: personName,
		recipientPhone: phone,
		deliveryAddress: address,
		description: z.string().trim().max(1000),
		weightGrams: z.number().int().min(1).max(100_000),
		serviceType: z.enum(ServiceType),
		pickupAt: z.coerce.date(),
	})
	.partial()
	.refine((data) => Object.keys(data).length > 0, {
		message: "No valid fields provided to update",
	});

export const shipmentListSchema = paginationSchema.extend({
	status: optionalEnum(z.enum(ShipmentStatus)),
	serviceType: optionalEnum(z.enum(ServiceType)),
	originHubId: optionalString(),
	destinationHubId: optionalString(),
	courierId: optionalString(),
	q: optionalString(),
});

export const shipmentSearchSchema = paginationSchema.extend({
	q: z.string().trim().min(1, "Search keyword is required"),
});

export const myAssignedSchema = paginationSchema.extend({
	status: optionalEnum(z.enum(ShipmentStatus)),
});

export const assignCourierSchema = z.object({
	courierId: z.string().trim().min(1, "courierId is required"),
});

export const updateStatusSchema = z.object({
	status: z.enum(ShipmentStatus),
	note: z.string().trim().max(500).optional(),
});

export const cancelShipmentSchema = z.object({
	note: z.string().trim().max(500).optional(),
});

export const idParamSchema = z.object({ id: z.string().trim().min(1) });
