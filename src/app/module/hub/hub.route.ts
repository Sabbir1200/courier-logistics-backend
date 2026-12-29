import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../utils/validateRequest";
import { HubController } from "./hub.controller";
import {
	hubListSchema,
	hubSchema,
	hubUpdateSchema,
	pricingSchema,
	serviceTypeParamsSchema,
	zoneListSchema,
	zoneSchema,
} from "./hub.validation";

// Auth is applied per route (not with router.use) because this router is
// mounted on the shared "/api/v1" prefix.
const router = Router();
const adminOnly = auth(Role.ADMIN);

router.get(
	"/zones",
	adminOnly,
	validateRequest(zoneListSchema, "query"),
	HubController.zones,
);
router.post(
	"/zones",
	adminOnly,
	validateRequest(zoneSchema),
	HubController.createZone,
);
router.delete("/zones/:id", adminOnly, HubController.deleteZone);

router.get(
	"/hubs",
	adminOnly,
	validateRequest(hubListSchema, "query"),
	HubController.hubs,
);
router.post(
	"/hubs",
	adminOnly,
	validateRequest(hubSchema),
	HubController.createHub,
);
router.patch(
	"/hubs/:id",
	adminOnly,
	validateRequest(hubUpdateSchema),
	HubController.updateHub,
);
router.delete("/hubs/:id", adminOnly, HubController.deleteHub);

// Pricing is public so customers can see rates before creating a shipment.
router.get("/pricing", HubController.pricing);
router.put(
	"/pricing/:serviceType",
	adminOnly,
	validateRequest(serviceTypeParamsSchema, "params"),
	validateRequest(pricingSchema),
	HubController.setPricing,
);

export const HubRoutes = router;
