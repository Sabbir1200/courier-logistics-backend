import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { uploadSingleImage } from "../../middleware/upload";
import { validateRequest } from "../../utils/validateRequest";
import { ShipmentController } from "./shipment.controller";
import {
	assignCourierSchema,
	cancelShipmentSchema,
	createShipmentSchema,
	myAssignedSchema,
	shipmentListSchema,
	shipmentSearchSchema,
	updateShipmentSchema,
	updateStatusSchema,
} from "./shipment.validation";

const router = Router();

// Every role may read shipments, but each is scoped to what they own.
router.use(auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN));

// Static paths must be declared before "/:id".
router.get(
	"/search",
	validateRequest(shipmentSearchSchema, "query"),
	ShipmentController.search,
);
router.get(
	"/my-assigned",
	auth(Role.COURIER, Role.ADMIN),
	validateRequest(myAssignedSchema, "query"),
	ShipmentController.myAssigned,
);

router.post(
	"/",
	auth(Role.CUSTOMER, Role.ADMIN),
	validateRequest(createShipmentSchema),
	ShipmentController.create,
);
router.get(
	"/",
	validateRequest(shipmentListSchema, "query"),
	ShipmentController.list,
);
router.get("/:id", ShipmentController.getOne);
router.patch(
	"/:id",
	auth(Role.CUSTOMER, Role.ADMIN),
	validateRequest(updateShipmentSchema),
	ShipmentController.update,
);
router.delete(
	"/:id",
	auth(Role.CUSTOMER, Role.ADMIN),
	ShipmentController.remove,
);

router.post(
	"/:id/assign",
	auth(Role.ADMIN),
	validateRequest(assignCourierSchema),
	ShipmentController.assign,
);
router.patch(
	"/:id/status",
	auth(Role.COURIER, Role.ADMIN),
	validateRequest(updateStatusSchema),
	ShipmentController.status,
);
router.post(
	"/:id/delivery-proof",
	auth(Role.COURIER),
	uploadSingleImage("image"),
	ShipmentController.deliveryProof,
);
router.post(
	"/:id/cancel",
	auth(Role.CUSTOMER, Role.ADMIN),
	validateRequest(cancelShipmentSchema),
	ShipmentController.cancel,
);

export const ShipmentRoutes = router;
