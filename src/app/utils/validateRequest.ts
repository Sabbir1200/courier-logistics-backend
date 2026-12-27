import httpStatus from "http-status"
import type { ZodType } from "zod"
import { AppError } from "./AppError"
import { catchAsync } from "./catchAsync"

type ValidationSource = "body" | "query" | "params"

export const validateRequest = (
  schema: ZodType,
  source: ValidationSource = "body",
) =>
    catchAsync(async (req, _res, next) => {
        const result = schema.safeParse(
            source === "body" ? req.body : source === "query" ? req.query : req.params,
        )

        if (!result.success) {
            throw new AppError(
                httpStatus.BAD_REQUEST,
                "Validation failed",
                result.error.issues.map((issue) => ({
                    path: issue.path.join("."),
                    message: issue.message,
                })),
            )
        }

        if (source === "query") req.validatedQuery = result.data
        else if (source === "params") req.validatedParams = result.data
        else req.body = result.data
        next()
    })
