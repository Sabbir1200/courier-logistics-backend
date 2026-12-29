import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import type { z } from "zod";
import config from "../../config";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type { Actor } from "../shipment/shipment.service";
import { PaymentService } from "./payment.service";
import type {
	initiatePaymentSchema,
	paymentListSchema,
	webhookSchema,
} from "./payment.validation";

const actor = (req: Request): Actor => {
	if (!req.user)
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User information is missing in the request",
		);
	return { userId: req.user.userId, role: req.user.role };
};

const idParam = (req: Request, name = "id") => {
	const value = req.params[name];
	return Array.isArray(value) ? value[0] : value;
};

const assertWebhookSecret = catchAsync(
	async (req: Request, _res: Response, next: NextFunction) => {
		const expected = config.payment_webhook_secret;
		if (!expected)
			throw new AppError(
				httpStatus.INTERNAL_SERVER_ERROR,
				"Payment webhook secret is not configured",
			);
		const provided = req.header("x-webhook-secret") ?? "";
		const a = Buffer.from(provided);
		const b = Buffer.from(expected);
		if (a.length !== b.length || !timingSafeEqual(a, b))
			throw new AppError(httpStatus.UNAUTHORIZED, "Invalid webhook secret");
		next();
	},
);

const initiate = catchAsync(async (req: Request, res: Response) => {
	const result = await PaymentService.initiate(
		actor(req),
		req.body as z.infer<typeof initiatePaymentSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.CREATED,
		success: true,
		message: "Payment initiated successfully",
		data: result,
	});
});

const webhook = catchAsync(async (req: Request, res: Response) => {
	const result = await PaymentService.webhook(
		req.body as z.infer<typeof webhookSchema>,
	);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Webhook processed successfully",
		data: result,
	});
});

const getOne = catchAsync(async (req: Request, res: Response) => {
	const result = await PaymentService.getById(actor(req), idParam(req));
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Payment fetched successfully",
		data: result,
	});
});

const listByShipment = catchAsync(async (req: Request, res: Response) => {
	const q = req.validatedQuery as z.infer<typeof paymentListSchema>;
	const { items, page, limit, total, totalPages } =
		await PaymentService.listForShipment(
			actor(req),
			idParam(req, "shipmentId"),
			q,
		);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Payments fetched successfully",
		data: items,
		meta: { page, limit, total, totalPages },
	});
});

export const PaymentController = {
	assertWebhookSecret,
	initiate,
	webhook,
	getOne,
	listByShipment,
};
