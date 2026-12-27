import { Router } from 'express'
import { Role } from '../../../generated/prisma/enums'
import { auth } from '../../middleware/checkAuth'
import { UserController } from './user.controller'

const router = Router()

router.use(auth(Role.CUSTOMER, Role.COURIER, Role.ADMIN))

router.get('/me', UserController.getMyProfile)
router.patch('/me', UserController.updateMyProfile)

export const UserRoutes = router
