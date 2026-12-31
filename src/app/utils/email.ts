import path from "node:path";
import ejs from "ejs";
import nodemailer, { type Transporter } from "nodemailer";
import config from "../config";

const TEMPLATE_DIR = path.join(process.cwd(), "template");

type TemplateData = Record<string, unknown> & {
	name?: string;
	email?: string;
	otp?: string;
	expiryMinutes?: number;
};

let transporter: Transporter | null = null;

const isSmtpConfigured = () =>
	Boolean(config.smtp_host && config.smtp_user && config.smtp_pass);

const getTransporter = () => {
	if (!transporter) {
		transporter = nodemailer.createTransport({
			host: config.smtp_host,
			port: config.smtp_port,
			secure: config.smtp_port === 465,
			auth: {
				user: config.smtp_user,
				pass: config.smtp_pass,
			},
		});
	}
	return transporter;
};

export const renderTemplate = (
	template: string,
	data: Record<string, unknown>,
) => ejs.renderFile(path.join(TEMPLATE_DIR, `${template}.ejs`), data);

export const sendTemplateEmail = async ({
	to,
	subject,
	template,
	data = {},
}: {
	to: string;
	subject: string;
	template: "welcome" | "forgot-password";
	data?: TemplateData;
}) => {
	const html = await renderTemplate(template, {
		...data,
		name: data.name ?? "there",
		frontendUrl: config.frontend_url,
		supportEmail: config.smtp_from || "support@example.com",
	});

	if (!isSmtpConfigured()) {
		if (config.node_env === "production")
			throw new Error("SMTP is not configured");
		console.info(
			`[email] SMTP not configured; preview for ${to} (${subject}):\n${html}`,
		);
		if (data.otp) console.info(`[email] OTP for ${to}: ${data.otp}`);
		return { delivered: false };
	}

	await getTransporter().sendMail({
		from: config.smtp_from || config.smtp_user,
		to,
		subject,
		html,
	});
	return { delivered: true };
};
