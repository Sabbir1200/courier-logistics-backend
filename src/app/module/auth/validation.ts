import { z } from "zod";

const emailSchema = z
	.string()
	.trim()
	.toLowerCase()
	.pipe(z.email("Invalid email address"));

const otpSchema = z
	.string()
	.trim()
	.regex(/^\d{6}$/, "One-time password must be 6 digits");

export const registerCustomerSchema = z.object({
	name: z.string().trim().min(1, "Name is required"),
	email: emailSchema,
	password: z.string().min(6, "Password must be at least 6 characters"),
});

export const loginUserSchema = z.object({
	email: emailSchema,
	password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
	email: emailSchema,
});

export const verifyOtpSchema = z.object({
	email: emailSchema,
	otp: otpSchema,
});

export const resetPasswordSchema = z.object({
	email: emailSchema,
	otp: otpSchema,
	newPassword: z.string().min(6, "Password must be at least 6 characters"),
});

export const googleLoginSchema = z.object({
	idToken: z.string().trim().min(1, "Google ID token is required"),
});

export type IRegisterCustomerPayload = z.infer<typeof registerCustomerSchema>;
export type ILoginUserPayload = z.infer<typeof loginUserSchema>;
