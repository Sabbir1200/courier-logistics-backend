import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../utils/validateRequest";
import { AuthController } from "./auth.controller";
import {
	forgotPasswordSchema,
	googleLoginSchema,
	loginUserSchema,
	registerCustomerSchema,
	resetPasswordSchema,
	verifyOtpSchema,
} from "./validation";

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
router.post(
	"/logout",
	auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN),
	AuthController.logout,
);
router.post(
	"/logout-all",
	auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN),
	AuthController.logoutAll,
);
router.get(
	"/sessions",
	auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN),
	AuthController.getActiveSessions,
);

router.post(
	"/forgot-password",
	validateRequest(forgotPasswordSchema),
	AuthController.forgotPassword,
);
router.post(
	"/verify-otp",
	validateRequest(verifyOtpSchema),
	AuthController.verifyOtp,
);
router.post(
	"/reset-password",
	validateRequest(resetPasswordSchema),
	AuthController.resetPassword,
);
router.post(
	"/google",
	validateRequest(googleLoginSchema),
	AuthController.googleLogin,
);

export const AuthRoutes = router;
