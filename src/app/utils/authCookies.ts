import type { Response } from "express";
import config from "../config";

const ONE_DAY_MS = 1000 * 60 * 60 * 24;
const SEVEN_DAYS_MS = ONE_DAY_MS * 7;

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
		maxAge: ONE_DAY_MS,
	});
	res.cookie("refreshToken", refreshToken, {
		...cookieOptions,
		maxAge: SEVEN_DAYS_MS,
	});
};
