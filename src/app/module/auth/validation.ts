import { z } from 'zod'

const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('Invalid email address'))

export const registerCustomerSchema = z.object({
    name: z.string().trim().min(1, 'Name is required'),
    email: emailSchema,
    password: z.string().min(6, 'Password must be at least 6 characters'),
})

export const loginUserSchema = z.object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required'),
})

export type IRegisterCustomerPayload = z.infer<typeof registerCustomerSchema>
export type ILoginUserPayload = z.infer<typeof loginUserSchema>
