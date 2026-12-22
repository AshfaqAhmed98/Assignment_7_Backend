import type { Request, Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  getAdminBatches as fetchAdminBatches,
  getAdminOverview as fetchAdminOverview,
  getAdminTransactions as fetchAdminTransactions,
  getAdminUsers as fetchAdminUsers,
  paymentStatuses,
  deleteAdminBatch as removeAdminBatch,
  deleteAdminUser as removeAdminUser,
  setOperatorVerification,
} from "./admin.service.js";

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
  if (!request.user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return false;
  }
  if (request.user.role !== "admin") {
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

export async function deleteAdminUser(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response)) || !request.user) return;
  const id = getId(request, response);
  if (!id) return;

  const result = await removeAdminUser(id, request.user.id);
  if (result === "not_found") {
    response.status(404).json({ message: "User not found." });
    return;
  }
  if (result === "self") {
    response.status(409).json({ message: "You cannot delete the account you are currently using." });
    return;
  }
  if (result === "last_admin") {
    response.status(409).json({ message: "The last administrator account cannot be deleted." });
    return;
  }
  if (result === "operator_has_batches") {
    response.status(409).json({
      message: "This operator still owns harvest batches. Reassign or remove those batches before deleting the account.",
    });
    return;
  }

  response.json({ message: "User account deleted." });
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

export async function deleteAdminBatch(
  request: Request,
  response: Response,
): Promise<void> {
  if (!(await requireAdmin(request, response))) return;
  const id = getId(request, response);
  if (!id) return;

  const result = await removeAdminBatch(id);
  if (result === "not_found") {
    response.status(404).json({ message: "Batch not found." });
    return;
  }
  if (result === "has_orders") {
    response.status(409).json({
      message: "Batches with confirmed, dispatched, or delivered orders cannot be deleted.",
    });
    return;
  }

  response.status(204).end();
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
