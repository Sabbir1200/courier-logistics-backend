import {
	v2 as cloudinary,
	type UploadApiOptions,
	type UploadApiResponse,
} from "cloudinary";
import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../utils/AppError";

let configured = false;

/** Lazily configures Cloudinary so startup does not fail without credentials. */
export const getCloudinary = () => {
	if (
		!config.cloudinary_cloud_name ||
		!config.cloudinary_api_key ||
		!config.cloudinary_api_secret
	)
		throw new AppError(
			httpStatus.SERVICE_UNAVAILABLE,
			"Image upload service is not configured",
		);

	if (!configured) {
		cloudinary.config({
			cloud_name: config.cloudinary_cloud_name,
			api_key: config.cloudinary_api_key,
			api_secret: config.cloudinary_api_secret,
			secure: true,
		});
		configured = true;
	}
	return cloudinary;
};

export const uploadImage = (filePath: string, options: UploadApiOptions = {}) =>
	getCloudinary().uploader.upload(filePath, { folder: "courier", ...options });

export const deleteImage = (publicId: string) =>
	getCloudinary().uploader.destroy(publicId);

/** Uploads an in-memory Multer buffer without writing to disk. */
export const uploadImageBuffer = (
	buffer: Buffer,
	options: UploadApiOptions = {},
): Promise<UploadApiResponse> =>
	new Promise((resolve, reject) => {
		const stream = getCloudinary().uploader.upload_stream(
			{
				folder: "courier",
				resource_type: "image",
				allowed_formats: ["jpg", "jpeg", "png", "webp"],
				use_filename: false,
				unique_filename: true,
				overwrite: false,
				...options,
				secure: true,
			},
			(error, result) => {
				if (error || !result) {
					console.error("[cloudinary] Upload failed");
					reject(
						new AppError(
							httpStatus.BAD_GATEWAY,
							"Image upload failed. Please try again.",
						),
					);
					return;
				}
				resolve(result);
			},
		);
		stream.end(buffer);
	});

/** Extracts the public id only from URLs belonging to this Cloudinary cloud. */
export const extractCloudinaryPublicId = (
	url?: string | null,
): string | null => {
	if (!url) return null;
	try {
		const parsed = new URL(url);
		if (parsed.hostname !== "res.cloudinary.com") return null;
		const prefix = `/${config.cloudinary_cloud_name}/image/upload/`;
		if (!parsed.pathname.startsWith(prefix)) return null;
		const withoutVersion = parsed.pathname
			.slice(prefix.length)
			.replace(/^v\d+\//, "");
		return withoutVersion.replace(/\.[a-zA-Z0-9]+$/, "") || null;
	} catch {
		return null;
	}
};

/** Best-effort cleanup; never fails the caller's request. */
export const deleteImageByUrl = async (url?: string | null): Promise<void> => {
	const publicId = extractCloudinaryPublicId(url);
	if (!publicId) return;
	try {
		await getCloudinary().uploader.destroy(publicId);
	} catch {
		console.error("[cloudinary] Failed to delete old image");
	}
};
