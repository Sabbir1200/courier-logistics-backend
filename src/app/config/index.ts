import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.join(process.cwd(), ".env") });

export default {
	node_env: process.env.NODE_ENV ?? "development",
	port: process.env.PORT ?? "5000",
	database_url: process.env.DATABASE_URL ?? "",
	backend_url: process.env.APP_URL ?? process.env.BACKEND_URL ?? "",
	frontend_url: process.env.FRONTEND_URL ?? "",
	bcrypt_salt_rounds: process.env.BCRYPT_SALT_ROUNDS ?? "10",
	jwt_access_secret: process.env.JWT_ACCESS_SECRET ?? "",
	jwt_refresh_secret: process.env.JWT_REFRESH_SECRET ?? "",
	jwt_access_expires_in: process.env.JWT_ACCESS_EXPIRES_IN ?? "1d",
	jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN ?? "7d",
	payment_checkout_base_url:
		process.env.PAYMENT_CHECKOUT_BASE_URL ??
		"https://checkout.example.com/session",
	payment_webhook_secret: process.env.PAYMENT_WEBHOOK_SECRET ?? "",
	otp_expiry_minutes: Number(process.env.OTP_EXPIRY_MINUTES) || 5,
	smtp_host: process.env.SMTP_HOST ?? "",
	smtp_port: Number(process.env.SMTP_PORT) || 587,
	smtp_user: process.env.SMTP_USER ?? "",
	smtp_pass: process.env.SMTP_PASS ?? "",
	smtp_from: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? "",
	google_client_id: process.env.GOOGLE_CLIENT_ID ?? "",
	redis_url: process.env.REDIS_URL ?? "",
	cloudinary_cloud_name: process.env.CLOUDINARY_CLOUD_NAME ?? "",
	cloudinary_api_key: process.env.CLOUDINARY_API_KEY ?? "",
	cloudinary_api_secret: process.env.CLOUDINARY_API_SECRET ?? "",
};
