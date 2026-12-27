import { z } from "zod"

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
})

export type Page = z.infer<typeof paginationSchema> & { q?: string }

export const pagination = (q: Page) => ({
  skip: (q.page - 1) * q.limit,
  take: q.limit,
})

export const paginated = <T>(items: T[], total: number, q: Page) => ({
  items,
  page: q.page,
  limit: q.limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / q.limit)),
})
