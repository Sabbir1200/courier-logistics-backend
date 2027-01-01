import { randomInt, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import httpStatus from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import { Role, UserStatus } from "../../../generated/prisma/enums";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { audit } from "../../utils/audit";
import { cacheGet, cacheSet } from "../../utils/cache";
import { sendTemplateEmail } from "../../utils/email";
import { jwtUtils } from "../../utils/jwt";
import { serializable } from "../../utils/transaction";
import type {
	ILoginUserPayload,
	IRegisterCustomerPayload,
	IRequestUser,
} from "./auth.interface";
import {
	getTokenExpiry,
	hashRefreshToken,
	issueSession,
	parseRefreshToken,
	type SessionMeta,
} from "./session";

const RESET_OTP_PREFIX = "password-reset:";
const OTP_COOLDOWN_SECONDS = 60;
const GOOGLE_PROVIDER_ID = "google";

const saltRounds = () => Number(config.bcrypt_salt_rounds) || 10;

/** Welcome emails are best-effort; signup must not fail on a mail outage. */
const sendWelcomeEmail = async (user: { name: string; email: string }) => {
	try {
		await sendTemplateEmail({
			to: user.email,
			subject: "Welcome to Courier & Logistics",
			template: "welcome",
			data: { name: user.name, email: user.email },
		});
	} catch (error) {
		console.error("[auth] Failed to send welcome email:", error);
	}
};

const registerCustomer = async (
	payload: IRegisterCustomerPayload,
	meta: SessionMeta = {},
) => {
	const { name, password } = payload;
	const email = payload.email.trim().toLowerCase();

	const isUserExists = await prisma.user.findUnique({
		where: { email },
	});

	if (isUserExists) {
		throw new AppError(
			httpStatus.CONFLICT,
			"User with this email already exists",
		);
	}

	const hashedPassword = await bcrypt.hash(password, saltRounds());

	const user = await prisma.user.create({
		data: {
			name,
			email,
			password: hashedPassword,
			role: Role.CUSTOMER,
			status: UserStatus.ACTIVE,
			emailVerified: false,
		},
		omit: { password: true },
	});

	await sendWelcomeEmail(user);

	return {
		user,
		...(await issueSession(user, meta)),
	};
};

const loginUser = async (
	payload: ILoginUserPayload,
	meta: SessionMeta = {},
) => {
	const { password } = payload;
	const email = payload.email.trim().toLowerCase();

	const user = await prisma.user.findUnique({
		where: { email },
	});

	if (!user) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid credentials");
	}

	if (user.status === UserStatus.BLOCKED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	}

	if (user.isDeleted || user.status === UserStatus.DELETED) {
		throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
	}

	const isPasswordMatched = await bcrypt.compare(password, user.password);

	if (!isPasswordMatched) {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid credentials");
	}

	return issueSession(user, meta);
};

const getMe = async (user: IRequestUser) => {
	const isUserExists = await prisma.user.findUnique({
		where: {
			id: user.userId,
		},
		omit: {
			password: true,
		},
	});

	if (!isUserExists) {
		throw new AppError(httpStatus.NOT_FOUND, "User not found");
	}

	return isUserExists;
};

/** Rotates the refresh token in place; replaying an old token revokes all sessions. */
const refreshToken = async (token: string, meta: SessionMeta = {}) => {
	const data = parseRefreshToken(token);
	const tokenHash = hashRefreshToken(token);

	const outcome = await serializable(async (tx) => {
		const now = new Date();
		const session = await tx.session.findFirst({
			where: {
				id: data.sessionId,
				userId: data.userId,
				token: tokenHash,
			},
		});

		if (!session) {
			// The token hash is no longer current. If the session still exists,
			// an already-rotated refresh token is being reused.
			const existing = await tx.session.findFirst({
				where: { id: data.sessionId, userId: data.userId },
				select: { id: true },
			});
			if (existing) {
				const revoked = await tx.session.updateMany({
					where: { userId: data.userId, revokedAt: null },
					data: { revokedAt: now },
				});
				await audit(
					tx,
					data.userId,
					"REFRESH_TOKEN_REUSE_DETECTED",
					"User",
					data.userId,
					{ sessionId: data.sessionId, revokedSessions: revoked.count },
				);
				// Return instead of throwing so the revocation commits.
				return {
					ok: false as const,
					message:
						"Refresh token reuse detected. All sessions have been revoked. Please log in again.",
				};
			}
			throw new AppError(httpStatus.UNAUTHORIZED, "Invalid refresh token");
		}

		if (session.revokedAt) {
			throw new AppError(httpStatus.UNAUTHORIZED, "Session has been revoked");
		}
		if (session.expiresAt <= now) {
			throw new AppError(httpStatus.UNAUTHORIZED, "Refresh token has expired");
		}

		const user = await tx.user.findUnique({
			where: { id: session.userId },
		});
		if (!user || user.isDeleted || user.status !== UserStatus.ACTIVE) {
			throw new AppError(
				httpStatus.UNAUTHORIZED,
				"User is inactive or not found",
			);
		}

		const payload = {
			userId: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
		};
		const newRefreshToken = jwtUtils.createToken(
			{
				...payload,
				type: "refresh",
				sessionId: session.id,
				jti: randomUUID(),
			},
			config.jwt_refresh_secret,
			config.jwt_refresh_expires_in,
		);
		const newAccessToken = jwtUtils.createToken(
			{
				...payload,
				type: "access",
				sessionId: session.id,
				jti: randomUUID(),
			},
			config.jwt_access_secret,
			config.jwt_access_expires_in,
		);

		await tx.session.update({
			where: { id: session.id },
			data: {
				token: hashRefreshToken(newRefreshToken),
				expiresAt: getTokenExpiry(newRefreshToken),
				ipAddress: meta.ipAddress ?? session.ipAddress,
				userAgent: meta.userAgent ?? session.userAgent,
			},
		});

		return {
			ok: true as const,
			accessToken: newAccessToken,
			refreshToken: newRefreshToken,
		};
	});

	if (!outcome.ok) {
		throw new AppError(httpStatus.UNAUTHORIZED, outcome.message);
	}
	return {
		accessToken: outcome.accessToken,
		refreshToken: outcome.refreshToken,
	};
};

/** Revokes the session for the current access token and/or refresh cookie. */
const logout = async (actor: IRequestUser, refreshTokenCookie?: string) => {
	const tokenHash = refreshTokenCookie
		? hashRefreshToken(refreshTokenCookie)
		: null;

	return serializable(async (tx) => {
		const where: Prisma.SessionWhereInput = {
			userId: actor.userId,
			revokedAt: null,
			expiresAt: { gt: new Date() },
			...(tokenHash
				? { OR: [{ id: actor.sessionId }, { token: tokenHash }] }
				: { id: actor.sessionId }),
		};
		const result = await tx.session.updateMany({
			where,
			data: { revokedAt: new Date() },
		});
		await audit(tx, actor.userId, "LOGOUT", "User", actor.userId, {
			revokedSessions: result.count,
		});
		return { revokedSessions: result.count };
	});
};

const logoutAll = async (actor: IRequestUser) =>
	serializable(async (tx) => {
		const result = await tx.session.updateMany({
			where: {
				userId: actor.userId,
				revokedAt: null,
				expiresAt: { gt: new Date() },
			},
			data: { revokedAt: new Date() },
		});
		await audit(tx, actor.userId, "LOGOUT_ALL", "User", actor.userId, {
			revokedSessions: result.count,
		});
		return { revokedSessions: result.count };
	});

const getActiveSessions = async (actor: IRequestUser) => {
	const sessions = await prisma.session.findMany({
		where: {
			userId: actor.userId,
			revokedAt: null,
			expiresAt: { gt: new Date() },
		},
		select: {
			id: true,
			ipAddress: true,
			userAgent: true,
			createdAt: true,
			expiresAt: true,
			updatedAt: true,
		},
		orderBy: { createdAt: "desc" },
	});

	return sessions.map((session) => ({
		id: session.id,
		ipAddress: session.ipAddress,
		userAgent: session.userAgent,
		createdAt: session.createdAt,
		expiresAt: session.expiresAt,
		lastUsedAt: session.updatedAt,
		current: session.id === actor.sessionId,
	}));
};

/** Sends a 6-digit one-time password for password reset. */
const forgotPassword = async (emailRaw: string) => {
	const email = emailRaw.trim().toLowerCase();
	const user = await prisma.user.findUnique({ where: { email } });

	// Do not disclose whether the account exists.
	if (!user || user.isDeleted || user.status !== UserStatus.ACTIVE)
		return { sent: false };

	const cooldownKey = `otp:cooldown:${email}`;
	if (await cacheGet<boolean>(cooldownKey))
		throw new AppError(
			httpStatus.TOO_MANY_REQUESTS,
			"Please wait before requesting another one-time password",
		);

	const otp = String(randomInt(100000, 1000000));
	const hashedOtp = await bcrypt.hash(otp, saltRounds());
	const expiresAt = new Date(
		Date.now() + config.otp_expiry_minutes * 60 * 1000,
	);
	const identifier = `${RESET_OTP_PREFIX}${email}`;

	await prisma.$transaction(async (tx) => {
		await tx.verification.deleteMany({ where: { identifier } });
		await tx.verification.create({
			data: { identifier, value: hashedOtp, expiresAt },
		});
	});

	try {
		await sendTemplateEmail({
			to: email,
			subject: "Your password reset one-time password",
			template: "forgot-password",
			data: {
				name: user.name,
				email,
				otp,
				expiryMinutes: config.otp_expiry_minutes,
			},
		});
	} catch (error) {
		await prisma.verification.deleteMany({ where: { identifier } });
		throw error;
	}

	await cacheSet(cooldownKey, true, OTP_COOLDOWN_SECONDS);
	return { sent: true };
};

const assertValidOtp = async (
	tx: Prisma.TransactionClient,
	email: string,
	otp: string,
) => {
	const verification = await tx.verification.findFirst({
		where: {
			identifier: `${RESET_OTP_PREFIX}${email}`,
			expiresAt: { gt: new Date() },
		},
		orderBy: { createdAt: "desc" },
	});

	if (!verification || !(await bcrypt.compare(otp, verification.value)))
		throw new AppError(
			httpStatus.BAD_REQUEST,
			"Invalid or expired one-time password",
		);

	return verification;
};

const verifyOtp = async (emailRaw: string, otp: string) => {
	await assertValidOtp(prisma, emailRaw.trim().toLowerCase(), otp.trim());
	return { verified: true };
};

const resetPassword = async (
	emailRaw: string,
	otp: string,
	newPassword: string,
) => {
	const email = emailRaw.trim().toLowerCase();
	const code = otp.trim();
	const hashedPassword = await bcrypt.hash(newPassword, saltRounds());

	return serializable(async (tx) => {
		const verification = await assertValidOtp(tx, email, code);
		const user = await tx.user.findUnique({ where: { email } });

		if (!user || user.isDeleted || user.status !== UserStatus.ACTIVE)
			throw new AppError(httpStatus.NOT_FOUND, "User not found");

		// Consume the OTP atomically so it can never be replayed.
		const consumed = await tx.verification.deleteMany({
			where: { id: verification.id },
		});
		if (consumed.count !== 1)
			throw new AppError(
				httpStatus.BAD_REQUEST,
				"Invalid or expired one-time password",
			);

		await tx.user.update({
			where: { id: user.id },
			data: { password: hashedPassword, needPasswordChange: false },
		});
		await tx.session.updateMany({
			where: { userId: user.id, revokedAt: null },
			data: { revokedAt: new Date() },
		});
		await audit(tx, user.id, "PASSWORD_RESET", "User", user.id);
		return { email };
	});
};

/** Custom Google login: verifies a Google-issued ID token on the backend. */
const googleLogin = async (idToken: string, meta: SessionMeta = {}) => {
	if (!config.google_client_id)
		throw new AppError(
			httpStatus.INTERNAL_SERVER_ERROR,
			"Google login is not configured",
		);

	let payload: TokenPayload | undefined;
	try {
		const client = new OAuth2Client(config.google_client_id);
		const ticket = await client.verifyIdToken({
			idToken,
			audience: config.google_client_id,
		});
		payload = ticket.getPayload();
	} catch {
		throw new AppError(httpStatus.UNAUTHORIZED, "Invalid Google ID token");
	}

	if (!payload?.email || !payload.email_verified || !payload.sub)
		throw new AppError(
			httpStatus.UNAUTHORIZED,
			"Google account email is not verified",
		);

	const email = payload.email.trim().toLowerCase();
	let user = await prisma.user.findUnique({
		where: { email },
		select: {
			id: true,
			name: true,
			email: true,
			role: true,
			status: true,
			isDeleted: true,
		},
	});
	let isNewUser = false;

	if (user) {
		if (user.isDeleted || user.status === UserStatus.DELETED)
			throw new AppError(httpStatus.FORBIDDEN, "User is deleted");
		if (user.status === UserStatus.BLOCKED)
			throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
	} else {
		// Random password prevents password login until a reset is requested.
		const placeholderPassword = await bcrypt.hash(randomUUID(), saltRounds());
		user = await prisma.user.create({
			data: {
				name: payload.name?.trim() || email.split("@")[0],
				email,
				password: placeholderPassword,
				profilePhoto: payload.picture ?? null,
				role: Role.CUSTOMER,
				status: UserStatus.ACTIVE,
				emailVerified: true,
			},
			select: {
				id: true,
				name: true,
				email: true,
				role: true,
				status: true,
				isDeleted: true,
			},
		});
		isNewUser = true;
	}

	await prisma.account.upsert({
		where: {
			providerId_accountId: {
				providerId: GOOGLE_PROVIDER_ID,
				accountId: payload.sub,
			},
		},
		update: { userId: user.id },
		create: {
			providerId: GOOGLE_PROVIDER_ID,
			accountId: payload.sub,
			userId: user.id,
			idToken,
			scope: "openid email profile",
		},
	});

	await prisma.auditLog.create({
		data: {
			actorId: user.id,
			action: isNewUser ? "GOOGLE_ACCOUNT_CREATED" : "GOOGLE_LOGIN",
			entity: "User",
			entityId: user.id,
		},
	});

	if (isNewUser) await sendWelcomeEmail(user);

	return {
		user: {
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
		},
		...(await issueSession(user, meta)),
	};
};

export const AuthService = {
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
