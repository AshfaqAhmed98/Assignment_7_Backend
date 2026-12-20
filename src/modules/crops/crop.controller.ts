import type { Request, Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  createCrop as createCropRecord,
  deleteCrop as deleteCropRecord,
  listCrops as fetchCrops,
  listPublicCrops as fetchPublicCrops,
  updateCrop as updateCropRecord,
} from "./crop.service.js";
import { cropCategories } from "./crop.model.js";

const cropInputSchema = z
  .object({
    imageUrl: z.string().trim().url().max(2048),
    name: z.string().trim().min(1).max(100),
    category: z.enum(cropCategories),
    season: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500).optional(),
    status: z.enum(["active", "inactive"]),
  })
  .strict();

const cropCreateSchema = cropInputSchema.extend({
  description: z.string().trim().min(1).max(500),
});

const cropPatchSchema = cropInputSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one crop field to update." },
);

function sendValidationError(response: Response, error: z.ZodError): void {
  response.status(400).json({
    message: error.issues[0]?.message ?? "Enter valid request details.",
  });
}

function getId(request: Request, response: Response): string | null {
  const id = request.params.id;
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    response.status(400).json({ message: "Enter a valid ID." });
    return null;
  }
  return id;
}

export async function listPublicCrops(
  _request: Request,
  response: Response,
): Promise<void> {
  response.json({ crops: await fetchPublicCrops() });
}

export async function listAdminCrops(
  _request: Request,
  response: Response,
): Promise<void> {
  response.json({ crops: await fetchCrops() });
}

export async function createAdminCrop(
  request: Request,
  response: Response,
): Promise<void> {
  const parsed = cropCreateSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  const result = await createCropRecord(parsed.data);
  if (result.kind === "duplicate") {
    response.status(409).json({ message: "A crop with that name already exists." });
    return;
  }
  response.status(201).json({ crop: result.crop });
}

export async function updateAdminCrop(
  request: Request,
  response: Response,
): Promise<void> {
  const id = getId(request, response);
  if (!id) return;
  const parsed = cropPatchSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  const result = await updateCropRecord(id, parsed.data);
  if (result.kind === "not_found") {
    response.status(404).json({ message: "Crop not found." });
  } else if (result.kind === "duplicate") {
    response.status(409).json({ message: "A crop with that name already exists." });
  } else {
    response.json({ crop: result.crop });
  }
}

export async function deleteAdminCrop(
  request: Request,
  response: Response,
): Promise<void> {
  const id = getId(request, response);
  if (!id) return;
  const result = await deleteCropRecord(id);
  if (result === "not_found") {
    response.status(404).json({ message: "Crop not found." });
  } else if (result === "referenced") {
    response.status(409).json({
      message: "This crop is used by a harvest batch and cannot be deleted.",
    });
  } else {
    response.json({ message: "Crop deleted." });
  }
}
