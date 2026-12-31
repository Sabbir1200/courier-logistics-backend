import type { Response } from "express";
import config from "../config";

const UNIT_MS: Record<string, number> = {
	s: 1000,
	sec: 1000,
	secs: 1000,
	second: 1000,
	seconds: 1000,
	m: 60 * 1000,
	min: 60 * 1000,
	mins: 60 * 1000,
	minute: 60 * 1000,
	minutes: 60 * 1000,
	h: 60 * 60 * 1000,
	hr: 60 * 60 * 1000,
	hrs: 60 * 60 * 1000,
	hour: 60 * 60 * 1000,
	hours: 60 * 60 * 1000,
	d: 24 * 60 * 60 * 1000,
	day: 24 * 60 * 60 * 1000,
	days: 24 * 60 * 60 * 1000,
	w: 7 * 24 * 60 * 60 * 1000,
	week: 7 * 24 * 60 * 60 * 1000,
	weeks: 7 * 24 * 60 * 60 * 1000,
};

const ONE_DAY_MS = UNIT_MS.d;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

/** Matches jsonwebtoken's `expiresIn` (numeric seconds or duration string). */
const expiryToMs = (value: string | number, fallbackMs: number): number => {
	if (typeof value === "number" && Number.isFinite(value) && value > 0)
		return value * 1000;
	if (typeof value !== "string") return fallbackMs;

	const trimmed = value.trim();
	if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;

	const match = /^(\d+)\s*([a-zA-Z]+)$/.exec(trimmed);
	if (!match) return fallbackMs;

	const unit = UNIT_MS[match[2].toLowerCase()];
	return unit ? Number(match[1]) * unit : fallbackMs;
};

// sameSite="none" requires secure=true, so browsers reject the old
// secure:false + sameSite:"none" combination used previously.
const cookieOptions = {
	httpOnly: true,
	secure: config.node_env === "production",
	sameSite:
		config.node_env === "production" ? ("none" as const) : ("lax" as const),
};

export const setAuthCookies = (
	res: Response,
	accessToken: string,
	refreshToken: string,
) => {
	res.cookie("accessToken", accessToken, {
		...cookieOptions,
		maxAge: expiryToMs(config.jwt_access_expires_in, ONE_DAY_MS),
	});
	res.cookie("refreshToken", refreshToken, {
		...cookieOptions,
		maxAge: expiryToMs(config.jwt_refresh_expires_in, SEVEN_DAYS_MS),
	});
};

export const clearAuthCookies = (res: Response) => {
	res.clearCookie("accessToken", cookieOptions);
	res.clearCookie("refreshToken", cookieOptions);
};
