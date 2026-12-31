import type { Request, Response } from "express";
import httpStatus from "http-status";
import type { z } from "zod";
import { AppError } from "../../utils/AppError";
import { clearAuthCookies, setAuthCookies } from "../../utils/authCookies";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type { IRequestUser } from "./auth.interface";
import { AuthService } from "./auth.service";
import { clientMeta } from "./session";
import type {
	forgotPasswordSchema,
	googleLoginSchema,
	loginUserSchema,
	registerCustomerSchema,
	resetPasswordSchema,
	verifyOtpSchema,
} from "./validation";

const authUser = (req: Request): IRequestUser & { sessionId: string } => {
	if (!req.user) {
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"User information is missing in the request",
		);
	}
	return req.user;
};

const registerCustomer = catchAsync(async (req: Request, res: Response) => {
	const payload = req.body as z.infer<typeof registerCustomerSchema>;
	const result = await AuthService.registerCustomer(payload, clientMeta(req));

	setAuthCookies(res, result.accessToken, result.refreshToken);

	sendResponse(res, {
		statusCode: httpStatus.CREATED,
		success: true,
		message: "Customer registered successfully",
		data: {
			accessToken: result.accessToken,
			refreshToken: result.refreshToken,
			user: result.user,
		},
	});
});

const loginUser = catchAsync(async (req: Request, res: Response) => {
	const payload = req.body as z.infer<typeof loginUserSchema>;
	const result = await AuthService.loginUser(payload, clientMeta(req));

	setAuthCookies(res, result.accessToken, result.refreshToken);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "User logged in successfully",
		data: {
			accessToken: result.accessToken,
			refreshToken: result.refreshToken,
		},
	});
});

const getMe = catchAsync(async (req: Request, res: Response) => {
	const result = await AuthService.getMe(authUser(req));
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "User profile fetched successfully",
		data: result,
	});
});

const refreshToken = catchAsync(async (req: Request, res: Response) => {
	const token =
		req.cookies?.refreshToken ??
		(typeof req.body?.refreshToken === "string"
			? req.body.refreshToken
			: undefined);
	if (!token) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Refresh token is missing");
	}
	const result = await AuthService.refreshToken(token, clientMeta(req));

	setAuthCookies(res, result.accessToken, result.refreshToken);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "New tokens generated successfully",
		data: {
			accessToken: result.accessToken,
			refreshToken: result.refreshToken,
		},
	});
});

const logout = catchAsync(async (req: Request, res: Response) => {
	const refreshCookie =
		typeof req.cookies?.refreshToken === "string"
			? req.cookies.refreshToken
			: undefined;
	const result = await AuthService.logout(authUser(req), refreshCookie);
	clearAuthCookies(res);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Logged out successfully",
		data: result,
	});
});

const logoutAll = catchAsync(async (req: Request, res: Response) => {
	const result = await AuthService.logoutAll(authUser(req));
	clearAuthCookies(res);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Logged out from all devices successfully",
		data: result,
	});
});

const getActiveSessions = catchAsync(async (req: Request, res: Response) => {
	const result = await AuthService.getActiveSessions(authUser(req));

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Active sessions fetched successfully",
		data: result,
	});
});

const forgotPassword = catchAsync(async (req: Request, res: Response) => {
	const { email } = req.body as z.infer<typeof forgotPasswordSchema>;
	await AuthService.forgotPassword(email);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message:
			"If an account exists for this email, a one-time password has been sent.",
		data: null,
	});
});

const verifyOtp = catchAsync(async (req: Request, res: Response) => {
	const { email, otp } = req.body as z.infer<typeof verifyOtpSchema>;
	await AuthService.verifyOtp(email, otp);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "One-time password verified successfully",
		data: null,
	});
});

const resetPassword = catchAsync(async (req: Request, res: Response) => {
	const { email, otp, newPassword } = req.body as z.infer<
		typeof resetPasswordSchema
	>;
	await AuthService.resetPassword(email, otp, newPassword);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Password reset successfully",
		data: null,
	});
});

const googleLogin = catchAsync(async (req: Request, res: Response) => {
	const { idToken } = req.body as z.infer<typeof googleLoginSchema>;
	const result = await AuthService.googleLogin(idToken, clientMeta(req));

	setAuthCookies(res, result.accessToken, result.refreshToken);

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Google login successful",
		data: {
			accessToken: result.accessToken,
			refreshToken: result.refreshToken,
			user: result.user,
		},
	});
});

export const AuthController = {
	registerCustomer,
	loginUser,
	getMe,
	refreshToken,
	logout,
	logoutAll,
	getActiveSessions,
	forgotPassword,
	verifyOtp,
	resetPassword,
	googleLogin,
};
