import { z } from "zod"
import { Role, UserStatus } from "../../../generated/prisma/enums"
import { paginationSchema } from "../../utils/pagination"

export const userListSchema = paginationSchema.extend({
  role: z.enum(Role).optional(),
  status: z.enum(UserStatus).optional(),
  q: z.string().trim().min(1).optional(),
})

export const roleUpdateSchema = z.object({
  role: z.enum([Role.CUSTOMER, Role.COURIER]),
})

export const statusUpdateSchema = z.object({
  status: z.enum([UserStatus.ACTIVE, UserStatus.BLOCKED]),
})

export const activeUpdateSchema = z.object({
  active: z.boolean(),
})

export const auditListSchema = paginationSchema.extend({
  entity: z.string().trim().min(1).optional(),
  entityId: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).optional(),
})
