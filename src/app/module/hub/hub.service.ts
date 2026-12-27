import type { z } from "zod"
import type { Prisma } from "../../../generated/prisma/client"
import { ServiceType } from "../../../generated/prisma/enums"
import { prisma } from "../../lib/prisma"
import { AppError } from "../../utils/AppError"
import { audit } from "../../utils/audit"
import { cacheDelete, cacheGet, cacheSet } from "../../utils/cache"
import { paginated, pagination, type Page } from "../../utils/pagination"
import { serializable } from "../../utils/transaction"
import { terminalStatuses } from "../shipment/shipment.logic"
import type {
  hubListSchema,
  hubSchema,
  hubUpdateSchema,
  pricingSchema,
  zoneSchema,
} from "./hub.validation"

const PRICING_CACHE_KEY = "pricing:all"

export const HubService = {
  async zones(q: Page) {
    const where: Prisma.ZoneWhereInput = {
      deletedAt: null,
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    }
    const [items, total] = await prisma.$transaction([
      prisma.zone.findMany({
        where,
        ...pagination(q),
        orderBy: { createdAt: q.sortOrder },
      }),
      prisma.zone.count({ where }),
    ])
    return paginated(items, total, q)
  },

  createZone: (actorId: string, data: z.infer<typeof zoneSchema>) =>
    serializable(async (tx) => {
      const zone = await tx.zone.create({ data })
      await audit(tx, actorId, "ZONE_CREATED", "Zone", zone.id)
      return zone
    }),

  deleteZone: (actorId: string, id: string) =>
    serializable(async (tx) => {
      if (await tx.hub.count({ where: { zoneId: id, deletedAt: null } }))
        throw new AppError(409, "Zone still has active hubs")
      const zone = await tx.zone.update({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date() },
      })
      await audit(tx, actorId, "ZONE_ARCHIVED", "Zone", id)
      return zone
    }),

  async hubs(q: z.infer<typeof hubListSchema>) {
    const where: Prisma.HubWhereInput = {
      deletedAt: null,
      zone: { deletedAt: null },
      ...(q.zoneId ? { zoneId: q.zoneId } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    }
    const [items, total] = await prisma.$transaction([
      prisma.hub.findMany({
        where,
        ...pagination(q),
        orderBy: { createdAt: q.sortOrder },
        include: { zone: true },
      }),
      prisma.hub.count({ where }),
    ])
    return paginated(items, total, q)
  },

  createHub: (actorId: string, data: z.infer<typeof hubSchema>) =>
    serializable(async (tx) => {
      await tx.zone.findUniqueOrThrow({
        where: { id: data.zoneId, deletedAt: null },
      })
      const hub = await tx.hub.create({ data })
      await audit(tx, actorId, "HUB_CREATED", "Hub", hub.id)
      return hub
    }),

  updateHub: (
    actorId: string,
    id: string,
    data: z.infer<typeof hubUpdateSchema>,
  ) =>
    serializable(async (tx) => {
      if (data.zoneId) {
        await tx.zone.findUniqueOrThrow({
          where: { id: data.zoneId, deletedAt: null },
        })
        if (
          await tx.shipment.count({
            where: { OR: [{ originHubId: id }, { destinationHubId: id }] },
          })
        )
          throw new AppError(
            409,
            "Cannot change zone of a hub with shipment history",
          )
      }
      const hub = await tx.hub.update({ where: { id, deletedAt: null }, data })
      await audit(tx, actorId, "HUB_UPDATED", "Hub", id)
      return hub
    }),

  deleteHub: (actorId: string, id: string) =>
    serializable(async (tx) => {
      if (
        await tx.shipment.count({
          where: {
            OR: [{ originHubId: id }, { destinationHubId: id }],
            status: { notIn: terminalStatuses },
          },
        })
      )
        throw new AppError(409, "Hub has active shipments")
      const hub = await tx.hub.update({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date() },
      })
      await audit(tx, actorId, "HUB_ARCHIVED", "Hub", id)
      return hub
    }),

  async pricing() {
    const cached = await cacheGet<unknown[]>(PRICING_CACHE_KEY)
    if (cached) return cached
    const rules = await prisma.pricingRule.findMany({
      orderBy: { serviceType: "asc" },
    })
    await cacheSet(PRICING_CACHE_KEY, rules, 30)
    return rules
  },

  async setPricing(
    actorId: string,
    serviceType: ServiceType,
    data: z.infer<typeof pricingSchema>,
  ) {
    const result = await serializable(async (tx) => {
      const rule = await tx.pricingRule.upsert({
        where: { serviceType },
        create: { serviceType, ...data },
        update: data,
      })
      await audit(tx, actorId, "PRICING_UPDATED", "PricingRule", rule.id, data)
      return rule
    })
    await cacheDelete(PRICING_CACHE_KEY)
    return result
  },
}
