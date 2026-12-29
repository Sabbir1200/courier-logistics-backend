import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../utils/validateRequest";
import { PaymentController } from "./payment.controller";
import {
	initiatePaymentSchema,
	paymentListSchema,
	webhookSchema,
} from "./payment.validation";

const router = Router();

// Public: called by the payment provider, authenticated by the shared secret header.
router.post(
	"/webhook",
	PaymentController.assertWebhookSecret,
	validateRequest(webhookSchema),
	PaymentController.webhook,
);

router.post(
	"/initiate",
	auth(Role.CUSTOMER, Role.ADMIN),
	validateRequest(initiatePaymentSchema),
	PaymentController.initiate,
);
router.get(
	"/shipment/:shipmentId",
	auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN),
	validateRequest(paymentListSchema, "query"),
	PaymentController.listByShipment,
);
router.get(
	"/:id",
	auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN),
	PaymentController.getOne,
);

export const PaymentRoutes = router;
