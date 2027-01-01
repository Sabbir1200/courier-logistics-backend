import { createHash, randomUUID } from "node:crypto";
import type { Request } from "express";
import httpStatus from "http-status";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { Role } from "../../../generated/prisma/enums";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { jwtUtils } from "../../utils/jwt";

export type SessionMeta = {
	ipAddress?: string | null;
	userAgent?: string | null;
};

type TokenUser = {
	id: string;
	name: string;
	email: string;
	role: Role;
};

const sanitizeIp = (ip?: string): string | null => {
	if (!ip) return null;
	const cleaned = ip.replace(/^::ffff:/, "").trim();
	return cleaned.length > 0 && cleaned.length <= 45 ? cleaned : null;
};

/** Captures only the direct peer IP (not spoofable proxy headers) and a capped UA. */
export const clientMeta = (req: Request): SessionMeta => ({
	ipAddress: sanitizeIp(req.ip ?? req.socket.remoteAddress),
	userAgent: req.get("user-agent")?.trim().slice(0, 255) || null,
});

/** Refresh tokens are stored only as SHA-256 hashes. */
export const hashRefreshToken = (token: string): string =>
	createHash("sha256").update(token).digest("hex");

export const getTokenExpiry = (token: string): Date => {
	const decoded = jwt.decode(token);
	if (
		!decoded ||
		typeof decoded === "string" ||
		typeof decoded.exp !== "number"
	)
		throw new AppError(
			httpStatus.INTERNAL_SERVER_ERROR,
			"Failed to determine token expiry",
		);
	return new Date(decoded.exp * 1000);
};

/** Creates a tracked session and its bound access/refresh token pair. */
export const issueSession = async (user: TokenUser, meta: SessionMeta = {}) => {
	const sessionId = randomUUID();
	const payload = {
		userId: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
	};

	const refreshToken = jwtUtils.createToken(
		{ ...payload, type: "refresh", sessionId, jti: randomUUID() },
		config.jwt_refresh_secret,
		config.jwt_refresh_expires_in,
	);
	const accessToken = jwtUtils.createToken(
		{ ...payload, type: "access", sessionId, jti: randomUUID() },
		config.jwt_access_secret,
		config.jwt_access_expires_in,
	);

	await prisma.session.create({
		data: {
			id: sessionId,
			token: hashRefreshToken(refreshToken),
			expiresAt: getTokenExpiry(refreshToken),
			ipAddress: meta.ipAddress ?? null,
			userAgent: meta.userAgent ?? null,
			userId: user.id,
		},
	});

	return { accessToken, refreshToken, sessionId };
};

export const parseRefreshToken = (token: string): JwtPayload => {
	const verified = jwtUtils.verifyToken(token, config.jwt_refresh_secret);
	if (!verified.success) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid refresh token");
	}
	const data = verified.data as JwtPayload;
	if (
		data.type !== "refresh" ||
		typeof data.sessionId !== "string" ||
		typeof data.userId !== "string" ||
		typeof data.jti !== "string"
	) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid refresh token");
	}
	return data;
};
