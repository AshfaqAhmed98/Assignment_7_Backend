import type { Request, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { OrderModel } from "../orders/order.model.js";
import {
  getOrderForPaymentResult,
  markOrderPaymentFailed,
} from "../orders/order.service.js";
import { markOrderPaid, validateSslCommerzPayment } from "./payment.service.js";

const callbackSchema = z.object({
  tran_id: z.string().min(1).max(64),
  val_id: z.string().min(1).optional(),
});

function getReturnUrl(
  status: "success" | "fail" | "cancel",
  tranId: string,
  batchId: string,
  reason?: "refund_pending",
): string {
  const url = new URL(`/payment/${status}`, env.clientUrls[0]);
  url.searchParams.set("tranId", tranId);
  url.searchParams.set("batchId", batchId);
  if (reason) url.searchParams.set("reason", reason);
  return url.toString();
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
    response.redirect(303, getReturnUrl("success", order.tranId, order.batchId));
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
    response.redirect(303, getReturnUrl("fail", order.tranId, order.batchId));
    return;
  }

  const settlement = await markOrderPaid(order.tranId);
  response.redirect(
    303,
    getReturnUrl(
      settlement === "paid" ? "success" : "fail",
      order.tranId,
      order.batchId,
      settlement === "refund_pending" ? "refund_pending" : undefined,
    ),
  );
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
  if (updatedOrder?.paymentStatus === "paid") {
    response.redirect(303, getReturnUrl("success", order.tranId, order.batchId));
    return;
  }
  const paymentResult = await getOrderForPaymentResult(order.tranId);
  response.redirect(
    303,
    getReturnUrl(
      paymentStatus === "cancelled" ? "cancel" : "fail",
      order.tranId,
      paymentResult?.batchId ?? order.batchId,
      paymentResult?.paymentStatus === "refund_pending" ? "refund_pending" : undefined,
    ),
  );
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
