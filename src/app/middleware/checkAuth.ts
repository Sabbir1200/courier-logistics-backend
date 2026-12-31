import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import type { JwtPayload } from "jsonwebtoken";
import { type Role, UserStatus } from "../../generated/prisma/enums";
import config from "../config";
import { prisma } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { catchAsync } from "../utils/catchAsync";
import { jwtUtils } from "../utils/jwt";

declare global {
	namespace Express {
		interface Request {
			user?: {
				email: string;
				name: string;
				userId: string;
				role: Role;
				sessionId: string;
			};
			validatedQuery?: unknown;
			validatedParams?: unknown;
		}
	}
}

export const auth = (...requiredRoles: Role[]) => {
	return catchAsync(
		async (req: Request, _res: Response, next: NextFunction) => {
			const token = req.cookies.accessToken
				? req.cookies.accessToken
				: req.headers.authorization?.startsWith("Bearer ")
					? req.headers.authorization.slice(7).trim()
					: req.headers.authorization;

			if (!token) {
				throw new AppError(
					httpStatus.UNAUTHORIZED,
					"You are not logged in. Please log in to access this resource.",
				);
			}

			const verifiedToken = jwtUtils.verifyToken(
				token,
				config.jwt_access_secret,
			);

			if (!verifiedToken.success) {
				throw new AppError(httpStatus.UNAUTHORIZED, verifiedToken.error);
			}

			const { userId, sessionId, type } = verifiedToken.data as JwtPayload;
			if (!userId || type !== "access" || typeof sessionId !== "string") {
				throw new AppError(httpStatus.UNAUTHORIZED, "Invalid access token");
			}

			const user = await prisma.user.findUnique({
				where: { id: userId },
			});

			if (!user || user.isDeleted || user.status === UserStatus.DELETED) {
				throw new AppError(
					httpStatus.UNAUTHORIZED,
					"User not found. Please log in again.",
				);
			}

			if (user.status === UserStatus.BLOCKED) {
				throw new AppError(
					httpStatus.FORBIDDEN,
					"Your account has been blocked. Please contact support.",
				);
			}

			// An access token is only valid while its backing session is active.
			const session = await prisma.session.findFirst({
				where: {
					id: sessionId,
					userId: user.id,
					revokedAt: null,
					expiresAt: { gt: new Date() },
				},
				select: { id: true },
			});

			if (!session) {
				throw new AppError(
					httpStatus.UNAUTHORIZED,
					"Session expired or revoked. Please log in again.",
				);
			}

			// Check permissions against the current role in the database, not the
			// role baked into the token when it was issued.
			if (requiredRoles.length && !requiredRoles.includes(user.role)) {
				throw new AppError(
					httpStatus.FORBIDDEN,
					"Forbidden. You don't have permission to access this resource.",
				);
			}

			req.user = {
				email: user.email,
				name: user.name,
				userId: user.id,
				role: user.role,
				sessionId: session.id,
			};

			next();
		},
	);
};
