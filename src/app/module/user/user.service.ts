import httpStatus from 'http-status'
import { prisma } from '../../lib/prisma'
import { AppError } from '../../utils/AppError'
import { IUpdateProfilePayload } from './user.interface'

export const userSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    profilePhoto: true,
    emailVerified: true,
    role: true,
    status: true,
    needPasswordChange: true,
    isDeleted: true,
    deletedAt: true,
    createdAt: true,
    updatedAt: true,
} as const

const getMyProfile = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: userSelect,
    })

    if (!user || user.isDeleted) {
        throw new AppError(httpStatus.NOT_FOUND, 'User not found')
    }

    return user
}

const updateMyProfile = async (userId: string, payload: IUpdateProfilePayload) => {
    const existingUser = await prisma.user.findUnique({
        where: { id: userId },
    })

    if (!existingUser || existingUser.isDeleted) {
        throw new AppError(httpStatus.NOT_FOUND, 'User not found')
    }

    const data: IUpdateProfilePayload = {}

    if (payload.name !== undefined) {
        if (typeof payload.name !== 'string' || !payload.name.trim()) {
            throw new AppError(httpStatus.BAD_REQUEST, 'Name must be a non-empty string', [
                { field: 'name', message: 'Name must be a non-empty string' },
            ])
        }
        data.name = payload.name.trim()
    }

    if (payload.phone !== undefined) {
        if (payload.phone !== null && typeof payload.phone !== 'string') {
            throw new AppError(httpStatus.BAD_REQUEST, 'Phone must be a string or null', [
                { field: 'phone', message: 'Phone must be a string or null' },
            ])
        }
        data.phone = payload.phone?.trim() || null
    }

    if (payload.profilePhoto !== undefined) {
        if (payload.profilePhoto !== null && typeof payload.profilePhoto !== 'string') {
            throw new AppError(httpStatus.BAD_REQUEST, 'Profile photo must be a string or null', [
                { field: 'profilePhoto', message: 'Profile photo must be a string or null' },
            ])
        }
        data.profilePhoto = payload.profilePhoto?.trim() || null
    }

    if (Object.keys(data).length === 0) {
        throw new AppError(httpStatus.BAD_REQUEST, 'No valid fields provided to update')
    }

    return prisma.user.update({
        where: { id: userId },
        data,
        select: userSelect,
    })
}

export const UserService = {
    getMyProfile,
    updateMyProfile,
}
