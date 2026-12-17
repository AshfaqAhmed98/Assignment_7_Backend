import type { Request, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { OrderModel } from "../orders/order.model.js";
import { markOrderPaymentFailed } from "../orders/order.service.js";
import { markOrderPaid, validateSslCommerzPayment } from "./payment.service.js";

const callbackSchema = z.object({
  tran_id: z.string().min(1).max(64),
  val_id: z.string().min(1).optional(),
});

function getReturnUrl(
  status: "success" | "failed" | "cancelled",
  tranId: string,
): string {
  return `${env.clientUrls[0]}/payment/return?status=${status}&tranId=${encodeURIComponent(tranId)}`;
}

export async function handleSslCommerzSuccess(
  request: Request,
  response: Response,
): Promise<void> {
  const parsed = callbackSchema.safeParse(request.body);
  if (!parsed.success || !parsed.data.val_id) {
    response.status(400).send("Invalid SSLCommerz callback.");
    return;
  }

  const order = await OrderModel.findOne({ tranId: parsed.data.tran_id }).exec();
  if (!order) {
    response.status(404).send("Order not found.");
    return;
  }

  if (order.paymentStatus === "paid") {
    response.redirect(303, getReturnUrl("success", order.tranId));
    return;
  }

  let isValid: boolean;
  try {
    isValid = await validateSslCommerzPayment(order, parsed.data.val_id);
  } catch (error: unknown) {
    console.error("Could not verify SSLCommerz payment:", error);
    response.status(502).send("Could not verify the payment. Please contact support.");
    return;
  }

  if (!isValid) {
    await markOrderPaymentFailed(order.tranId, "failed");
    response.redirect(303, getReturnUrl("failed", order.tranId));
    return;
  }

  await markOrderPaid(order.tranId);
  const updatedOrder = await OrderModel.findOne({ tranId: order.tranId }).exec();
  const result = updatedOrder?.paymentStatus === "paid" ? "success" : "failed";
  response.redirect(303, getReturnUrl(result, order.tranId));
}

async function handleUnsuccessfulCallback(
  request: Request,
  response: Response,
  paymentStatus: "failed" | "cancelled",
): Promise<void> {
  const parsed = callbackSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).send("Invalid SSLCommerz callback.");
    return;
  }

  const order = await OrderModel.findOne({ tranId: parsed.data.tran_id }).exec();
  if (!order) {
    response.status(404).send("Order not found.");
    return;
  }

  await markOrderPaymentFailed(order.tranId, paymentStatus);
  const updatedOrder = await OrderModel.findOne({ tranId: order.tranId }).exec();
  const result =
    updatedOrder?.paymentStatus === "paid" ? "success" : paymentStatus;
  response.redirect(303, getReturnUrl(result, order.tranId));
}

export function handleSslCommerzFailure(
  request: Request,
  response: Response,
): Promise<void> {
  return handleUnsuccessfulCallback(request, response, "failed");
}

export function handleSslCommerzCancellation(
  request: Request,
  response: Response,
): Promise<void> {
  return handleUnsuccessfulCallback(request, response, "cancelled");
}

export async function handleSslCommerzIpn(
  request: Request,
  response: Response,
): Promise<void> {
  const parsed = callbackSchema.safeParse(request.body);
  if (!parsed.success || !parsed.data.val_id) {
    response.status(400).send("Invalid SSLCommerz IPN.");
    return;
  }

  const order = await OrderModel.findOne({ tranId: parsed.data.tran_id }).exec();
  if (!order) {
    response.status(404).send("Order not found.");
    return;
  }

  if (order.paymentStatus !== "paid") {
    const isValid = await validateSslCommerzPayment(order, parsed.data.val_id);
    if (!isValid) {
      response.status(400).send("Payment validation failed.");
      return;
    }
    await markOrderPaid(order.tranId);
  }
  response.status(200).send("Payment notification accepted.");
}
