import type { z } from "zod"
import type { Prisma } from "../../../generated/prisma/client"
import { Role, UserStatus } from "../../../generated/prisma/enums"
import { prisma } from "../../lib/prisma"
import { audit } from "../../utils/audit"
import { AppError } from "../../utils/AppError"
import { paginated, pagination, type Page } from "../../utils/pagination"
import { serializable } from "../../utils/transaction"
import { terminalStatuses } from "../shipment/shipment.logic"
import { userSelect } from "../user/user.service"
import type { auditListSchema, userListSchema } from "./admin.validation"

async function assertModifiable(
  tx: Prisma.TransactionClient,
  id: string,
  actorId: string,
) {
  if (id === actorId)
    throw new AppError(403, "Cannot alter your own admin account")
  const user = await tx.user.findUnique({
    where: { id, deletedAt: null },
    select: userSelect,
  })
  if (!user || user.isDeleted) throw new AppError(404, "User not found")
  if (user.role === Role.ADMIN)
    throw new AppError(403, "Admin accounts are protected")
  const activeJobs = await tx.shipment.count({
    where: {
      OR: [{ courierId: id }, { customerId: id }],
      status: { notIn: terminalStatuses },
      deletedAt: null,
    },
  })
  if (activeJobs) throw new AppError(409, "User has active shipments")
  return user
}

export const AdminService = {
  async users(q: z.infer<typeof userListSchema>) {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      isDeleted: false,
      ...(q.role ? { role: q.role } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { email: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    }
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: userSelect,
        ...pagination(q),
        orderBy: { createdAt: q.sortOrder },
      }),
      prisma.user.count({ where }),
    ])
    return paginated(items, total, q)
  },

  role: (actorId: string, id: string, role: "CUSTOMER" | "COURIER") =>
    serializable(async (tx) => {
      const user = await assertModifiable(tx, id, actorId)
      const result = await tx.user.update({
        where: { id },
        data: { role },
        select: userSelect,
      })
      await tx.session.deleteMany({ where: { userId: id } })
      await audit(tx, actorId, "ROLE_CHANGED", "User", id, {
        from: user.role,
        to: role,
      })
      return result
    }),

  status: (
    actorId: string,
    id: string,
    status: "ACTIVE" | "BLOCKED",
  ) =>
    serializable(async (tx) => {
      const user = await assertModifiable(tx, id, actorId)
      const result = await tx.user.update({
        where: { id },
        data: { status },
        select: userSelect,
      })
      if (status === UserStatus.BLOCKED)
        await tx.session.deleteMany({ where: { userId: id } })
      await audit(tx, actorId, "USER_STATUS_CHANGED", "User", id, {
        from: user.status,
        to: status,
      })
      return result
    }),

  active: (actorId: string, id: string, active: boolean) =>
    AdminService.status(
      actorId,
      id,
      active ? UserStatus.ACTIVE : UserStatus.BLOCKED,
    ),

  archive: (actorId: string, id: string) =>
    serializable(async (tx) => {
      await assertModifiable(tx, id, actorId)
      const result = await tx.user.update({
        where: { id },
        data: {
          status: UserStatus.DELETED,
          isDeleted: true,
          deletedAt: new Date(),
        },
        select: userSelect,
      })
      await tx.session.deleteMany({ where: { userId: id } })
      await audit(tx, actorId, "USER_ARCHIVED", "User", id)
      return result
    }),

  async dashboard() {
    const [users, shipments, payments, earnings] = await prisma.$transaction([
      prisma.user.groupBy({
        by: ["role"],
        orderBy: { role: "asc" },
        where: {
          status: UserStatus.ACTIVE,
          isDeleted: false,
          deletedAt: null,
        },
        _count: { _all: true },
      }),
      prisma.shipment.groupBy({
        by: ["status"],
        orderBy: { status: "asc" },
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      prisma.payment.aggregate({
        where: { status: "PAID" },
        _sum: { amountCents: true },
        _count: { _all: true },
      }),
      prisma.courierEarning.aggregate({ _sum: { amountCents: true } }),
    ])
    return {
      users,
      shipments,
      revenueCents: payments._sum.amountCents ?? 0,
      verifiedPayments: payments._count._all,
      courierEarningsCents: earnings._sum.amountCents ?? 0,
      currency: "USD",
    }
  },

  async logs(q: z.infer<typeof auditListSchema>) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.q ? { action: { contains: q.q, mode: "insensitive" } } : {}),
    }
    const [items, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        ...pagination(q),
        orderBy: { createdAt: q.sortOrder },
      }),
      prisma.auditLog.count({ where }),
    ])
    return paginated(items, total, q)
  },

  async earnings(courierId: string, q: Page) {
    const where = { courierId }
    const [items, total, sum] = await prisma.$transaction([
      prisma.courierEarning.findMany({
        where,
        ...pagination(q),
        orderBy: { createdAt: q.sortOrder },
      }),
      prisma.courierEarning.count({ where }),
      prisma.courierEarning.aggregate({ where, _sum: { amountCents: true } }),
    ])
    return {
      ...paginated(items, total, q),
      totalEarnedCents: sum._sum.amountCents ?? 0,
      currency: "USD",
    }
  },
}
