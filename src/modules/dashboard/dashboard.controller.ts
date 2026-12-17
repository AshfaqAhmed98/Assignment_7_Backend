import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../auth.js";
import {
  getBuyerOrders,
  getBuyerOverview,
  getBuyerPayments,
} from "./dashboard.service.js";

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
