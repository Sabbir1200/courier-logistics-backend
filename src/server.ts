import app from "./app";
import config from "./app/config";
import { prisma } from "./app/lib/prisma";
import { seedDatabase } from "./seed";

const PORT = config.port;

const requiredEnv = {
	DATABASE_URL: config.database_url,
	JWT_ACCESS_SECRET: config.jwt_access_secret,
	JWT_REFRESH_SECRET: config.jwt_refresh_secret,
	PAYMENT_WEBHOOK_SECRET: config.payment_webhook_secret,
};

const main = async () => {
	const missing = Object.entries(requiredEnv)
		.filter(([, value]) => !value)
		.map(([key]) => key);
	if (missing.length) {
		console.error(
			`Missing required environment variables: ${missing.join(", ")}`,
		);
		process.exit(1);
	}

	try {
		await prisma.$connect();
		console.log("Connected to the database successfully.");
		await seedDatabase();
		app.listen(PORT, () => {
			console.log(`Server is running on port ${PORT}`);
		});
	} catch (error) {
		console.error("Error starting the server:", error);
		await prisma.$disconnect();
		process.exit(1);
	}
};

main();
