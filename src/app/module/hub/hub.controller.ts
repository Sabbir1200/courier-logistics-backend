import type { Request, Response } from "express"
import httpStatus from "http-status"
import type { z } from "zod"
import type { ServiceType } from "../../../generated/prisma/enums"
import { AppError } from "../../utils/AppError"
import { catchAsync } from "../../utils/catchAsync"
import type { Page } from "../../utils/pagination"
import { sendResponse } from "../../utils/sendResponse"
import { HubService } from "./hub.service"
import type { hubListSchema, hubSchema, hubUpdateSchema, pricingSchema } from "./hub.validation"

const actorId = (req: Request) => {
  if (!req.user)
    throw new AppError(httpStatus.UNAUTHORIZED, "User information is missing in the request")
  return req.user.userId
}

const idParam = (req: Request) =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id

const zones = catchAsync(async (req: Request, res: Response) => {
  const { items, page, limit, total, totalPages } = await HubService.zones(
    req.validatedQuery as Page,
  )

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Zones fetched successfully",
    data: items,
    meta: { page, limit, total, totalPages },
  })
})

const createZone = catchAsync(async (req: Request, res: Response) => {
  const result = await HubService.createZone(actorId(req), req.body)

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Zone created successfully",
    data: result,
  })
})

const deleteZone = catchAsync(async (req: Request, res: Response) => {
  const result = await HubService.deleteZone(actorId(req), idParam(req))

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Zone archived successfully",
    data: result,
  })
})

const hubs = catchAsync(async (req: Request, res: Response) => {
  const q = req.validatedQuery as z.infer<typeof hubListSchema>
  const { items, page, limit, total, totalPages } = await HubService.hubs(q)

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Hubs fetched successfully",
    data: items,
    meta: { page, limit, total, totalPages },
  })
})

const createHub = catchAsync(async (req: Request, res: Response) => {
  const result = await HubService.createHub(
    actorId(req),
    req.body as z.infer<typeof hubSchema>,
  )

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Hub created successfully",
    data: result,
  })
})

const updateHub = catchAsync(async (req: Request, res: Response) => {
  const result = await HubService.updateHub(
    actorId(req),
    idParam(req),
    req.body as z.infer<typeof hubUpdateSchema>,
  )

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Hub updated successfully",
    data: result,
  })
})

const deleteHub = catchAsync(async (req: Request, res: Response) => {
  const result = await HubService.deleteHub(actorId(req), idParam(req))

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Hub archived successfully",
    data: result,
  })
})

const pricing = catchAsync(async (_req: Request, res: Response) => {
  const result = await HubService.pricing()

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Pricing rules fetched successfully",
    data: result,
  })
})

const setPricing = catchAsync(async (req: Request, res: Response) => {
  const result = await HubService.setPricing(
    actorId(req),
    req.validatedParams as ServiceType,
    req.body as z.infer<typeof pricingSchema>,
  )

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Pricing rule updated successfully",
    data: result,
  })
})

export const HubController = {
  zones,
  createZone,
  deleteZone,
  hubs,
  createHub,
  updateHub,
  deleteHub,
  pricing,
  setPricing,
}
