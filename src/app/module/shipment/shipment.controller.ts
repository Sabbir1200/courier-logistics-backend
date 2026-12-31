import type { Request, Response } from "express";
import httpStatus from "http-status";
import type { z } from "zod";
import { requireImageFile } from "../../middleware/upload";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { type Actor, ShipmentService } from "./shipment.service";
import type {
	assignCourierSchema,
	cancelShipmentSchema,
	createShipmentSchema,
	myAssignedSchema,
	shipmentListSchema,
	shipmentSearchSchema,
	updateShipmentSchema,
	updateStatusSchema,
} from "./shipment.validation";

const actor = (req: Request): Actor => {
	if (!req.user)
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User information is missing in the request",
		);
	return { userId: req.user.userId, role: req.user.role };
};

const idParam = (req: Request) =>
	Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

const create = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.create(
		actor(req).userId,
		req.body as z.infer<typeof createShipmentSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.CREATED,
		success: true,
		message: "Shipment created successfully",
		data: result,
	});
});

const list = catchAsync(async (req: Request, res: Response) => {
	const q = req.validatedQuery as z.infer<typeof shipmentListSchema>;
	const { items, page, limit, total, totalPages } = await ShipmentService.list(
		actor(req),
		q,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipments fetched successfully",
		data: items,
		meta: { page, limit, total, totalPages },
	});
});

const search = catchAsync(async (req: Request, res: Response) => {
	const q = req.validatedQuery as z.infer<typeof shipmentSearchSchema>;
	const { items, page, limit, total, totalPages } =
		await ShipmentService.search(actor(req), q);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipments fetched successfully",
		data: items,
		meta: { page, limit, total, totalPages },
	});
});

const myAssigned = catchAsync(async (req: Request, res: Response) => {
	const q = req.validatedQuery as z.infer<typeof myAssignedSchema>;
	const { items, page, limit, total, totalPages } =
		await ShipmentService.myAssigned(actor(req).userId, q);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Assigned shipments fetched successfully",
		data: items,
		meta: { page, limit, total, totalPages },
	});
});

const getOne = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.getById(actor(req), idParam(req));
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipment fetched successfully",
		data: result,
	});
});

const update = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.update(
		actor(req),
		idParam(req),
		req.body as z.infer<typeof updateShipmentSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipment updated successfully",
		data: result,
	});
});

const remove = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.softDelete(actor(req), idParam(req));
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipment deleted successfully",
		data: result,
	});
});

const assign = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.assign(
		actor(req),
		idParam(req),
		req.body as z.infer<typeof assignCourierSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Courier assigned successfully",
		data: result,
	});
});

const status = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.updateStatus(
		actor(req),
		idParam(req),
		req.body as z.infer<typeof updateStatusSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipment status updated successfully",
		data: result,
	});
});

const cancel = catchAsync(async (req: Request, res: Response) => {
	const result = await ShipmentService.cancel(
		actor(req),
		idParam(req),
		req.body as z.infer<typeof cancelShipmentSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Shipment cancelled successfully",
		data: result,
	});
});

const deliveryProof = catchAsync(async (req: Request, res: Response) => {
	const file = requireImageFile(req.file);
	const result = await ShipmentService.uploadDeliveryProof(
		actor(req),
		idParam(req),
		file,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Delivery proof uploaded successfully",
		data: result,
	});
});

export const ShipmentController = {
	create,
	list,
	search,
	myAssigned,
	getOne,
	update,
	remove,
	assign,
	status,
	deliveryProof,
	cancel,
};
