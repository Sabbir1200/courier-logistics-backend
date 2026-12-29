import { z } from "zod";

/** Treats empty query parameters (e.g. `?status=`) as absent. */
export const emptyToUndefined = (value: unknown) =>
	typeof value === "string" && value.trim() === "" ? undefined : value;

export const optionalEnum = <E extends z.ZodTypeAny>(schema: E) =>
	z.preprocess(emptyToUndefined, schema.optional());

export const optionalString = () =>
	z.preprocess(emptyToUndefined, z.string().trim().min(1).optional());
