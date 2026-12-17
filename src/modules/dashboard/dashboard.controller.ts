import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import mongoose from "mongoose";
import { z } from "zod";
import { auth } from "../../auth.js";
import {
  createOperatorBatch,
  getActiveCrops,
  getBuyerOrders,
  getBuyerOverview,
  getBuyerPayments,
  getOperatorBatchOrders,
  getOperatorBatches,
  getOperatorOverview,
  deleteOperatorBatch,
  updateOperatorBatch,
  updateOperatorBatchStatus,
} from "./dashboard.service.js";

const operatorBatchSchema = z
  .object({
    cropName: z
      .string()
      .trim()
      .min(1),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(2000),
    imageUrl: z.string().trim().url().max(2048),
    district: z.string().trim().min(1).max(100),
    harvestDate: z
      .string()
      .min(1)
      .refine((value) => Number.isFinite(Date.parse(value)), {
        message: "Enter a valid harvest date.",
      })
      .transform((value) => new Date(value))
      .refine((value) => value.getTime() > Date.now(), {
        message: "Harvest date must be in the future.",
      }),
    totalKg: z.number().positive(),
    pricePerKg: z.number().positive(),
    minimumOrderKg: z.number().positive(),
    deliveryCharge: z.number().positive(),
  })
  .strict()
  .refine((value) => value.minimumOrderKg <= value.totalKg, {
    message: "Minimum order cannot exceed total kilograms.",
    path: ["minimumOrderKg"],
  });

const batchActionSchema = z.object({
  action: z.enum(["dispatched", "delivered", "cancelled"]),
});

async function getSession(request: Request, response: Response) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ message: "Sign in to view your dashboard." });
    return null;
  }
  return session;
}

async function getOperatorSession(
  request: Request,
  response: Response,
  requireVerified = false,
) {
  const session = await getSession(request, response);
  if (!session) return null;
  if (session.user.role !== "operator") {
    response.status(403).json({ message: "Only operators can access this resource." });
    return null;
  }
  if (requireVerified && session.user.isVerified !== true) {
    response.status(403).json({ message: "Your operator account must be verified." });
    return null;
  }
  return session;
}

function getBatchId(request: Request, response: Response): string | null {
  const id = request.params.id;
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    response.status(400).json({ message: "Enter a valid batch ID." });
    return null;
  }
  return id;
}

function sendValidationError(response: Response, error: z.ZodError): void {
  response.status(400).json({
    message: error.issues[0]?.message ?? "Enter valid batch details.",
  });
}

export async function getOperatorDashboardOverview(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  const overview = await getOperatorOverview(session.user.id);
  response.json({ overview });
}

export async function getOperatorCrops(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  response.json({ crops: await getActiveCrops() });
}

export async function getOperatorBatchList(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  const batches = await getOperatorBatches(session.user.id);
  response.json({ batches });
}

export async function createOperatorBatchHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response, true);
  if (!session) return;

  const parsed = operatorBatchSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const batch = await createOperatorBatch(
    session.user.id,
    session.user.name,
    session.user.email,
    session.user.farmName?.trim() || session.user.name,
    parsed.data,
  );
  if (!batch) {
    response.status(400).json({ message: "Choose a crop that is currently active." });
    return;
  }
  response.status(201).json({ batch });
}

export async function updateOperatorBatchHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  const batchId = getBatchId(request, response);
  if (!batchId) return;

  const parsed = operatorBatchSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const result = await updateOperatorBatch(
    session.user.id,
    batchId,
    parsed.data,
  );
  if (result.kind === "not_found") {
    response.status(404).json({ message: "Batch not found." });
    return;
  }
  if (result.kind === "inactive_crop") {
    response.status(400).json({ message: "Choose a crop that is currently active." });
    return;
  }
  if (result.kind === "not_open") {
    response.status(409).json({ message: "Only open batches can be edited." });
    return;
  }
  if (result.kind === "below_sold") {
    response.status(400).json({
      message: `Total kilograms cannot be below the ${result.soldKg} kg already sold.`,
    });
    return;
  }
  if (result.kind === "conflict") {
    response.status(409).json({
      message: "The batch changed while it was being edited. Reload and try again.",
    });
    return;
  }
  response.json({ batch: result.batch });
}

export async function deleteOperatorBatchHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  const batchId = getBatchId(request, response);
  if (!batchId) return;

  const result = await deleteOperatorBatch(session.user.id, batchId);
  if (result === "not_found") {
    response.status(404).json({ message: "Batch not found." });
  } else if (result === "has_orders") {
    response.status(409).json({
      message: "Batches with confirmed, dispatched, or delivered orders cannot be deleted.",
    });
  } else {
    response.status(204).end();
  }
}

export async function updateOperatorBatchStatusHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  const batchId = getBatchId(request, response);
  if (!batchId) return;
  const parsed = batchActionSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const result = await updateOperatorBatchStatus(
    session.user.id,
    batchId,
    parsed.data.action,
  );
  if (result === "not_found") {
    response.status(404).json({ message: "Batch not found." });
    return;
  }
  if (result === "invalid_transition") {
    response.status(409).json({
      message: "That batch status transition is not allowed.",
    });
    return;
  }
  response.json({ message: "Batch status updated." });
}

export async function getOperatorBatchOrdersHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getOperatorSession(request, response);
  if (!session) return;
  const batchId = getBatchId(request, response);
  if (!batchId) return;
  const result = await getOperatorBatchOrders(session.user.id, batchId);
  if (!result) {
    response.status(404).json({ message: "Batch not found." });
    return;
  }
  response.json(result);
}

export async function getDashboardOverview(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getSession(request, response);
  if (!session) return;

  if (session.user.role !== "user") {
    response.status(403).json({ message: "Only buyers can view the dashboard overview." });
    return;
  }

  const overview = await getBuyerOverview(session.user.id);
  response.json({ role: session.user.role, overview });
}

export async function getMyOrders(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getSession(request, response);
  if (!session) return;
  if (session.user.role !== "user") {
    response.status(403).json({ message: "Only buyers can view buyer orders." });
    return;
  }

  const orders = await getBuyerOrders(
    session.user.id,
    typeof request.query.status === "string" ? request.query.status : undefined,
  );
  if (!orders) {
    response.status(400).json({ message: "Choose a valid order status filter." });
    return;
  }
  response.json({ orders });
}

export async function getMyPayments(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await getSession(request, response);
  if (!session) return;
  if (session.user.role !== "user") {
    response.status(403).json({ message: "Only buyers can view buyer payments." });
    return;
  }

  const payments = await getBuyerPayments(session.user.id);
  response.json({ payments });
}
