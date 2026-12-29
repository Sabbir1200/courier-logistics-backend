import { z } from "zod";
import { Role, UserStatus } from "../../../generated/prisma/enums";
import { paginationSchema } from "../../utils/pagination";
import { optionalEnum, optionalString } from "../../utils/validation";

export const userListSchema = paginationSchema.extend({
	role: optionalEnum(z.enum(Role)),
	status: optionalEnum(z.enum(UserStatus)),
	q: optionalString(),
});

export const roleUpdateSchema = z.object({
	role: z.enum([Role.CUSTOMER, Role.COURIER]),
});

export const statusUpdateSchema = z.object({
	status: z.enum([UserStatus.ACTIVE, UserStatus.BLOCKED]),
});

export const activeUpdateSchema = z.object({
	active: z.boolean(),
});

export const auditListSchema = paginationSchema.extend({
	entity: optionalString(),
	entityId: optionalString(),
	q: optionalString(),
});
