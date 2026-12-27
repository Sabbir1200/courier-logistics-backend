import { z } from 'zod'

export const updateProfileSchema = z
    .object({
        name: z.string().trim().min(1, 'Name must be a non-empty string').optional(),
        phone: z.string().trim().nullable().optional(),
        profilePhoto: z.string().trim().nullable().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: 'No valid fields provided to update',
    })

export type IUpdateProfilePayload = z.infer<typeof updateProfileSchema>
