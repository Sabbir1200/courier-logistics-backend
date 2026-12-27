import type { Request, Response } from "express"
import httpStatus from "http-status"
import type { z } from "zod"
import { AppError } from "../../utils/AppError"
import { catchAsync } from "../../utils/catchAsync"
import type { Page } from "../../utils/pagination"
import { sendResponse } from "../../utils/sendResponse"
import { AdminService } from "./admin.service"
import type { auditListSchema, userListSchema } from "./admin.validation"

const actorId = (req: Request) => {
  if (!req.user)
    throw new AppError(httpStatus.UNAUTHORIZED, "User information is missing in the request")
  return req.user.userId
}

const idParam = (req: Request) =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id

const users = catchAsync(async (req: Request, res: Response) => {
  const q = req.validatedQuery as z.infer<typeof userListSchema>
  const { items, page, limit, total, totalPages } = await AdminService.users(q)

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Users fetched successfully",
    data: items,
    meta: { page, limit, total, totalPages },
  })
})

const role = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.role(
    actorId(req),
    idParam(req),
    req.body.role,
  )

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User role updated successfully",
    data: result,
  })
})

const status = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.status(
    actorId(req),
    idParam(req),
    req.body.status,
  )

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User status updated successfully",
    data: result,
  })
})

const active = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.active(
    actorId(req),
    idParam(req),
    req.body.active,
  )

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User active state updated successfully",
    data: result,
  })
})

const archive = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.archive(actorId(req), idParam(req))

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User archived successfully",
    data: result,
  })
})

const dashboard = catchAsync(async (_req: Request, res: Response) => {
  const result = await AdminService.dashboard()

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Dashboard fetched successfully",
    data: result,
  })
})

const logs = catchAsync(async (req: Request, res: Response) => {
  const q = req.validatedQuery as z.infer<typeof auditListSchema>
  const { items, page, limit, total, totalPages } = await AdminService.logs(q)

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Audit logs fetched successfully",
    data: items,
    meta: { page, limit, total, totalPages },
  })
})

const earnings = catchAsync(async (req: Request, res: Response) => {
  const q = req.validatedQuery as Page
  const { items, page, limit, total, totalPages, totalEarnedCents, currency } =
    await AdminService.earnings(idParam(req), q)

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Courier earnings fetched successfully",
    data: { items, totalEarnedCents, currency },
    meta: { page, limit, total, totalPages },
  })
})

export const AdminController = {
  users,
  role,
  status,
  active,
  archive,
  dashboard,
  logs,
  earnings,
}
