import { z } from "zod";
import { ServiceType } from "../../../generated/prisma/enums";
import { paginationSchema } from "../../utils/pagination";
import { optionalString } from "../../utils/validation";

export const zoneListSchema = paginationSchema.extend({
	q: optionalString(),
});

export const zoneSchema = z.object({
	name: z.string().trim().min(1, "Zone name is required"),
	code: z
		.string()
		.trim()
		.min(1, "Zone code is required")
		.transform((value) => value.toUpperCase()),
});

export const hubListSchema = paginationSchema.extend({
	zoneId: optionalString(),
	q: optionalString(),
});

export const hubSchema = z.object({
	code: z
		.string()
		.trim()
		.min(1, "Hub code is required")
		.transform((value) => value.toUpperCase()),
	name: z.string().trim().min(1, "Hub name is required"),
	address: z.string().trim().min(1, "Hub address is required"),
	zoneId: z.string().trim().min(1, "Zone ID is required"),
});

export const hubUpdateSchema = hubSchema
	.partial()
	.refine((data) => Object.keys(data).length > 0, {
		message: "No valid fields provided to update",
	});

export const pricingSchema = z.object({
	baseCents: z.number().int().min(0),
	perKgCents: z.number().int().min(0),
	crossZoneCents: z.number().int().min(0),
});

export const serviceTypeSchema = z.enum(ServiceType);

export const serviceTypeParamsSchema = z.object({
	serviceType: serviceTypeSchema,
});
