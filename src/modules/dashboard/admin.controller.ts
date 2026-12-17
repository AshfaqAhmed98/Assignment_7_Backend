import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import mongoose from "mongoose";
import { z } from "zod";
import { auth } from "../../auth.js";
import {
  createCrop,
  deleteCrop,
  getAdminBatches as fetchAdminBatches,
  getAdminOverview as fetchAdminOverview,
  getAdminTransactions as fetchAdminTransactions,
  getAdminUsers as fetchAdminUsers,
  listCrops,
  paymentStatuses,
  setOperatorVerification,
  updateCrop,
} from "./admin.service.js";

const cropInputSchema = z
  .object({
    imageUrl: z.string().trim().url().max(2048),
    name: z.string().trim().min(1).max(100),
    category: z.string().trim().min(1).max(80),
    season: z.string().trim().min(1).max(100),
    status: z.enum(["active", "inactive"]),
  })
  .strict();

const cropPatchSchema = cropInputSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one crop field to update." },
);

const verificationSchema = z
  .object({ isVerified: z.boolean() })
  .strict();

const batchStatuses = [
  "open",
  "closed",
  "completed",
  "dispatched",
  "delivered",
  "cancelled",
] as const;
const userRoles = ["user", "operator", "admin"] as const;

async function requireAdmin(request: Request, response: Response): Promise<boolean> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ message: "Sign in to access the admin dashboard." });
    return false;
  }
  if (session.user.role !== "admin") {
    response.status(403).json({ message: "Only administrators can access this resource." });
    return false;
  }
  return true;
}

function getId(request: Request, response: Response): string | null {
  const id = request.params.id;
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    response.status(400).json({ message: "Enter a valid ID." });
    return null;
  }
  return id;
}

function sendValidationError(response: Response, error: z.ZodError): void {
  response.status(400).json({
    message: error.issues[0]?.message ?? "Enter valid request details.",
  });
}

function getSingleQueryValue(
  request: Request,
  key: string,
  response: Response,
): string | undefined | null {
  const value = request.query[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    response.status(400).json({ message: `Choose a valid ${key} filter.` });
    return null;
  }
  return value;
}

export async function getAdminOverview(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  response.json({ overview: await fetchAdminOverview() });
}

export async function listAdminCrops(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  response.json({ crops: await listCrops() });
}

export async function createAdminCrop(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  const parsed = cropInputSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  const result = await createCrop(parsed.data);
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
  if (!(await requireAdmin(request, response))) return;
  const id = getId(request, response);
  if (!id) return;
  const parsed = cropPatchSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  const result = await updateCrop(id, parsed.data);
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
  if (!(await requireAdmin(request, response))) return;
  const id = getId(request, response);
  if (!id) return;
  const result = await deleteCrop(id);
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

export async function getAdminUsers(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  const role = getSingleQueryValue(request, "role", response);
  if (role === null) return;
  if (role !== undefined && role !== "all" && !userRoles.some((value) => value === role)) {
    response.status(400).json({ message: "Choose a valid user role filter." });
    return;
  }
  response.json({ users: await fetchAdminUsers(role) });
}

export async function updateOperatorVerification(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  const id = getId(request, response);
  if (!id) return;
  const parsed = verificationSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  const user = await setOperatorVerification(id, parsed.data.isVerified);
  if (!user) {
    response.status(404).json({ message: "Operator not found." });
    return;
  }
  response.json({ user });
}

export async function getAdminBatches(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  const status = getSingleQueryValue(request, "status", response);
  if (status === null) return;
  if (
    status !== undefined &&
    status !== "all" &&
    !batchStatuses.some((value) => value === status)
  ) {
    response.status(400).json({ message: "Choose a valid batch status filter." });
    return;
  }
  response.json({ batches: await fetchAdminBatches(status) });
}

export async function getAdminTransactions(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  const status = getSingleQueryValue(request, "status", response);
  if (status === null) return;
  if (
    status !== undefined &&
    status !== "all" &&
    !paymentStatuses.some((value) => value === status)
  ) {
    response.status(400).json({ message: "Choose a valid payment status filter." });
    return;
  }
  const result = await fetchAdminTransactions(
    status === "all" || status === undefined
      ? undefined
      : paymentStatuses.find((value) => value === status),
  );
  response.json(result);
}
