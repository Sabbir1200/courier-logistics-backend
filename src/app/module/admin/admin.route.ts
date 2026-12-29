import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { paginationSchema } from "../../utils/pagination";
import { validateRequest } from "../../utils/validateRequest";
import { AdminController } from "./admin.controller";
import {
	activeUpdateSchema,
	auditListSchema,
	roleUpdateSchema,
	statusUpdateSchema,
	userListSchema,
} from "./admin.validation";

const router = Router();

router.use(auth(Role.ADMIN));

router.get(
	"/users",
	validateRequest(userListSchema, "query"),
	AdminController.users,
);
router.patch(
	"/users/:id/role",
	validateRequest(roleUpdateSchema),
	AdminController.role,
);
router.patch(
	"/users/:id/status",
	validateRequest(statusUpdateSchema),
	AdminController.status,
);
router.patch(
	"/users/:id/active",
	validateRequest(activeUpdateSchema),
	AdminController.active,
);
router.delete("/users/:id", AdminController.archive);

router.get("/dashboard", AdminController.dashboard);
router.get("/dashboard-stats", AdminController.dashboard);
router.get(
	"/logs",
	validateRequest(auditListSchema, "query"),
	AdminController.logs,
);
router.get(
	"/audit-logs",
	validateRequest(auditListSchema, "query"),
	AdminController.logs,
);
router.get(
	"/couriers/:id/earnings",
	validateRequest(paginationSchema, "query"),
	AdminController.earnings,
);

export const AdminRoutes = router;
