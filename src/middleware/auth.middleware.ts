import type { NextFunction, Request, Response } from "express";
import { ObjectId, type Document } from "mongodb";
import { auth } from "../auth.js";
import { authDatabase } from "../config/auth-database.js";

export type AuthenticatedUser = {
  id: string;
  email: string;
  name: string;
  farmName: string;
  role: string;
  isVerified: boolean;
};

type AuthUserRecord = Document & {
  _id?: ObjectId | string;
  id?: string;
  email: string;
  name?: string;
  farmName?: string;
  role?: string;
  isVerified?: boolean;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function verifyToken(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const authorization = request.get("authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return;
  }

  const { payload } = await auth.api.verifyJWT({ body: { token: match[1] } });
  if (!payload || typeof payload.email !== "string" || !payload.email.trim()) {
    response.status(401).json({ message: "The Bearer token is invalid or expired." });
    return;
  }

  const user = await authDatabase
    .collection<AuthUserRecord>("user")
    .findOne({ email: payload.email.toLowerCase() });
  if (!user) {
    response.status(401).json({ message: "The account for this token no longer exists." });
    return;
  }

  request.user = {
    id: user.id ?? user._id?.toString() ?? "",
    email: user.email,
    name: user.name ?? "",
    farmName: user.farmName ?? "",
    role: user.role ?? "user",
    isVerified: user.isVerified === true,
  };
  if (!request.user.id) {
    response.status(401).json({ message: "The account for this token is invalid." });
    return;
  }

  next();
}

function requireRole(
  request: Request,
  response: Response,
  role: "user" | "operator" | "admin",
): boolean {
  if (!request.user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return false;
  }
  if (request.user.role !== role) {
    response.status(403).json({ message: `Only ${role}s can access this resource.` });
    return false;
  }
  return true;
}

export function verifyUser(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (requireRole(request, response, "user")) next();
}

export function verifyOperator(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (requireRole(request, response, "operator")) next();
}

export function verifyVerifiedOperator(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (!requireRole(request, response, "operator")) return;
  if (request.user?.isVerified !== true) {
    response.status(403).json({ message: "Your operator account must be verified." });
    return;
  }
  next();
}

export function verifyAdmin(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (requireRole(request, response, "admin")) next();
}
