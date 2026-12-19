import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { uploadImageToImgbb } from "./image.service.js";

const imageMimeTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function getImageMimeType(image: Buffer): string | null {
  if (
    image.length >= 8 &&
    image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    image.length >= 12 &&
    image.toString("ascii", 0, 4) === "RIFF" &&
    image.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (image.length >= 6 && ["GIF87a", "GIF89a"].includes(image.toString("ascii", 0, 6))) {
    return "image/gif";
  }
  return null;
}

export async function uploadImageHandler(
  request: Request,
  response: Response,
): Promise<void> {
  if (!env.imgbbApiKey) {
    response.status(503).json({
      message: "Photo uploads are not configured. Add IMGBB_API_KEY to the backend environment.",
    });
    return;
  }

  if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
    response.status(400).json({ message: "Choose an image to upload." });
    return;
  }

  const contentType = request.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const detectedType = getImageMimeType(request.body);
  if (!contentType || !imageMimeTypes.has(contentType) || detectedType !== contentType) {
    response.status(400).json({
      message: "Upload a valid JPEG, PNG, WebP, or GIF image.",
    });
    return;
  }

  try {
    const imageUrl = await uploadImageToImgbb(request.body, env.imgbbApiKey);
    response.status(201).json({ imageUrl });
  } catch (error: unknown) {
    console.error(
      "ImgBB image upload failed.",
      error instanceof Error ? error.name : "Unknown error",
    );
    response.status(502).json({
      message: "The image could not be uploaded to ImgBB. Please try again.",
    });
  }
}
