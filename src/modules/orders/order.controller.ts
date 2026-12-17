import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { auth } from "../../auth.js";
import { env } from "../../config/env.js";
import {
  createPendingOrder,
  markOrderPaymentFailed,
  OrderRequestError,
  startSslCommerzPayment,
} from "./order.service.js";

const createOrderSchema = z.object({
  batchId: z.string().regex(/^[a-f\d]{24}$/i, "A valid harvest batch is required."),
  quantityKg: z.number().int().positive(),
  phone: z.string().trim().min(5).max(25),
  deliveryDistrict: z.string().trim().min(1).max(100),
  deliveryAddress: z.string().trim().min(5).max(500),
});

export async function createOrder(request: Request, response: Response): Promise<void> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ message: "Sign in as a buyer to place a pre-order." });
    return;
  }
  if (session.user.role !== "user") {
    response.status(403).json({ message: "Only buyer accounts can place pre-orders." });
    return;
  }

  const parsed = createOrderSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      message: parsed.error.issues[0]?.message ?? "Enter valid order details.",
    });
    return;
  }

  if (!env.sslCommerzStoreId || !env.sslCommerzStorePassword || !env.publicApiUrl) {
    response.status(503).json({
      message: "Online payment is not configured yet. Please try again later.",
    });
    return;
  }

  let order: Awaited<ReturnType<typeof createPendingOrder>>;
  try {
    order = await createPendingOrder(
      {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      },
      parsed.data,
    );
  } catch (error: unknown) {
    if (error instanceof OrderRequestError) {
      response.status(error.statusCode).json({ message: error.message });
      return;
    }
    throw error;
  }

  try {
    const paymentUrl = await startSslCommerzPayment(order);
    response.status(201).json({
      orderId: order._id.toString(),
      tranId: order.tranId,
      paymentUrl,
    });
  } catch (error: unknown) {
    console.error("Could not start SSLCommerz checkout:", error);
    await markOrderPaymentFailed(order.tranId, "failed");
    response.status(502).json({
      message: "Your order could not be sent to SSLCommerz. Please try again.",
    });
  }
}
