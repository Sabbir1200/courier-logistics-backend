import type { Request, Response } from "express";
import httpStatus from "http-status";
import { requireImageFile } from "../../middleware/upload";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { UserService } from "./user.service";

const getMyProfile = catchAsync(async (req: Request, res: Response) => {
	if (!req.user) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User information is missing in the request",
		);
	}

	const result = await UserService.getMyProfile(req.user.userId);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Profile fetched successfully",
		data: result,
	});
});

const updateMyProfile = catchAsync(async (req: Request, res: Response) => {
	if (!req.user) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User information is missing in the request",
		);
	}

	const result = await UserService.updateMyProfile(req.user.userId, req.body);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Profile updated successfully",
		data: result,
	});
});

const uploadAvatar = catchAsync(async (req: Request, res: Response) => {
	if (!req.user) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User information is missing in the request",
		);
	}

	const file = requireImageFile(req.file);
	const result = await UserService.uploadAvatar(req.user.userId, file);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Profile picture uploaded successfully",
		data: result,
	});
});

export const UserController = {
	getMyProfile,
	updateMyProfile,
	uploadAvatar,
};
