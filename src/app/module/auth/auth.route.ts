import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../utils/validateRequest";
import { AuthController } from "./auth.controller";
import { loginUserSchema, registerCustomerSchema } from "./validation";

const router = Router();

router.post(
	"/register",
	validateRequest(registerCustomerSchema),
	AuthController.registerCustomer,
);
router.post(
	"/login",
	validateRequest(loginUserSchema),
	AuthController.loginUser,
);
router.get(
	"/me",
	auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN),
	AuthController.getMe,
);
router.post("/refresh-token", AuthController.refreshToken);

export const AuthRoutes = router;
