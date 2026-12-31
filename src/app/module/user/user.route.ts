import { Router } from "express";
import { Role } from "../../../generated/prisma/enums";
import { auth } from "../../middleware/checkAuth";
import { uploadSingleImage } from "../../middleware/upload";
import { validateRequest } from "../../utils/validateRequest";
import { UserController } from "./user.controller";
import { updateProfileSchema } from "./validation";

const router = Router();

router.use(auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN));

router.get("/me", UserController.getMyProfile);
router.patch(
	"/me",
	validateRequest(updateProfileSchema),
	UserController.updateMyProfile,
);
router.post(
	"/me/avatar",
	uploadSingleImage("avatar"),
	UserController.uploadAvatar,
);

export const UserRoutes = router;
