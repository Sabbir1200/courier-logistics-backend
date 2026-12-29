import cookieParser from "cookie-parser";
import cors from "cors";
import express, {
	type Application,
	type Request,
	type Response,
} from "express";
import httpStatus from "http-status";
import config from "./app/config";
import { globalErrorHandler } from "./app/middleware/globalErrorHandler";
import { notFound } from "./app/middleware/notFound";
import { AdminRoutes } from "./app/module/admin/admin.route";
import { AuthRoutes } from "./app/module/auth/auth.route";
import { HubRoutes } from "./app/module/hub/hub.route";
import { PaymentRoutes } from "./app/module/payment/payment.route";
import { ShipmentRoutes } from "./app/module/shipment/shipment.route";
import { UserRoutes } from "./app/module/user/user.route";

const app: Application = express();

app.use(
	cors({
		origin: config.frontend_url,
		credentials: true,
	}),
);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());

app.use("/api/v1/auth", AuthRoutes);
app.use("/api/v1/users", UserRoutes);
app.use("/api/v1/shipments", ShipmentRoutes);
app.use("/api/v1/payments", PaymentRoutes);
app.use("/api/v1", HubRoutes);
app.use("/api/v1/admin", AdminRoutes);

app.get("/", async (_req: Request, res: Response) => {
	res.status(httpStatus.OK).json({
		success: true,
		statusCode: httpStatus.OK,
		message: "Welcome to Courier & Logistics Management Platform",
		data: null,
	});
});

app.use(notFound);
app.use(globalErrorHandler);

export default app;
