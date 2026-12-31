import type { NextFunction, Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import multer from "multer";
import { AppError } from "../utils/AppError";
import { catchAsync } from "../utils/catchAsync";

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set([
	"image/jpeg",
	"image/jpg",
	"image/png",
	"image/webp",
]);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1, fields: 10 },
	fileFilter: (_req, file, cb) => {
		const extensionOk = ALLOWED_EXTENSIONS.test(file.originalname);
		const mimeOk = ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase());
		if (!extensionOk || !mimeOk) {
			cb(
				new AppError(
					httpStatus.BAD_REQUEST,
					"Only JPEG, JPG, PNG and WEBP images are allowed",
				),
			);
			return;
		}
		cb(null, true);
	},
});

/** Parses one image field and converts Multer errors into AppError responses. */
export const uploadSingleImage = (fieldName: string): RequestHandler => {
	const handler = upload.single(fieldName);
	return catchAsync(async (req: Request, res: Response, next: NextFunction) => {
		await new Promise<void>((resolve, reject) => {
			handler(req, res, (err: unknown) => {
				if (err instanceof multer.MulterError) {
					reject(
						new AppError(
							httpStatus.BAD_REQUEST,
							err.code === "LIMIT_FILE_SIZE"
								? "Image must be 5 MB or smaller"
								: err.message,
						),
					);
					return;
				}
				if (err) {
					reject(err);
					return;
				}
				resolve();
			});
		});
		next();
	});
};

export const requireImageFile = (file?: Express.Multer.File) => {
	if (!file) {
		throw new AppError(httpStatus.BAD_REQUEST, "Image file is required");
	}
	return file;
};
