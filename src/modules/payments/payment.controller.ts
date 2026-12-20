import type { Request, Response } from "express";
import type Stripe from "stripe";
import { z } from "zod";
import { env } from "../../config/env.js";
import { OrderModel } from "../orders/order.model.js";
import {
  getOrderForPaymentResult,
  markOrderPaymentFailed,
} from "../orders/order.service.js";
import { PaymentModel } from "./payment.model.js";
import {
  markOrderPaid,
  settleStripeCheckoutSession,
  validateSslCommerzPayment,
} from "./payment.service.js";
import { getStripeClient } from "./stripe.service.js";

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
    response.redirect(303, getReturnUrl("success", order.tranId, order.batchId.toString()));
    return;
  }

  let validation: Awaited<ReturnType<typeof validateSslCommerzPayment>>;
  try {
    validation = await validateSslCommerzPayment(order, parsed.data.val_id);
  } catch (error: unknown) {
    console.error("Could not verify SSLCommerz payment:", error);
    response.status(502).send("Could not verify the payment. Please contact support.");
    return;
  }

  if (!validation) {
    await markOrderPaymentFailed(order.tranId, "failed");
    response.redirect(303, getReturnUrl("fail", order.tranId, order.batchId.toString()));
    return;
  }

  const settlement = await markOrderPaid(order.tranId, "SSLCommerz", validation);
  response.redirect(
    303,
    getReturnUrl(
      "success",
      order.tranId,
      order.batchId.toString(),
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
    response.redirect(303, getReturnUrl("success", order.tranId, order.batchId.toString()));
    return;
  }
  const paymentResult = await getOrderForPaymentResult(order.tranId);
  response.redirect(
    303,
    getReturnUrl(
      paymentStatus === "cancelled" ? "cancel" : "fail",
      order.tranId,
      paymentResult?.batchId ?? order.batchId.toString(),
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
    const validation = await validateSslCommerzPayment(order, parsed.data.val_id);
    if (!validation) {
      response.status(400).send("Payment validation failed.");
      return;
    }
    await markOrderPaid(order.tranId, "SSLCommerz", validation);
  }
  response.status(200).send("Payment notification accepted.");
}

export async function handleStripeWebhook(
  request: Request,
  response: Response,
): Promise<void> {
  const signature = request.header("stripe-signature");
  if (!env.stripeSecretKey || !env.stripeWebhookSecret) {
    response.status(503).send("Stripe webhook is not configured.");
    return;
  }
  if (!Buffer.isBuffer(request.body) || !signature) {
    response.status(400).send("Invalid Stripe webhook request.");
    return;
  }

  let event: Stripe.Event;
  try {
    event = getStripeClient().webhooks.constructEvent(
      request.body,
      signature,
      env.stripeWebhookSecret,
    );
  } catch (error: unknown) {
    console.warn("Stripe webhook signature verification failed:", error);
    response.status(400).send("Invalid Stripe webhook signature.");
    return;
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const result = await settleStripeCheckoutSession(
      event.data.object as Stripe.Checkout.Session,
    );
    if (result.kind === "invalid" || result.kind === "not_found") {
      console.error(`Stripe checkout session ${event.id} did not match a pending order.`);
      response.status(400).send("Stripe checkout session did not match an order.");
      return;
    }
    response.status(200).send(
      result.kind === "settled" ? "Stripe payment accepted." : "Stripe payment is not complete.",
    );
    return;
  }

  if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    const tranId = session.metadata?.tranId;
    if (tranId) {
      await markOrderPaymentFailed(
        tranId,
        event.type === "checkout.session.expired" ? "cancelled" : "failed",
        "Stripe",
      );
    }
  }
  response.status(200).send("Stripe event received.");
}

export async function handleStripeCheckoutReturn(
  request: Request,
  response: Response,
): Promise<void> {
  const sessionId = request.query.session_id;
  if (typeof sessionId !== "string" || !sessionId.startsWith("cs_test_")) {
    response.status(400).send("Invalid Stripe checkout session.");
    return;
  }

  try {
    const session = await getStripeClient().checkout.sessions.retrieve(sessionId);
    const result = await settleStripeCheckoutSession(session);
    if (result.kind === "settled") {
      response.redirect(
        303,
        getReturnUrl(
          "success",
          result.tranId,
          result.batchId,
          result.result === "refund_pending" ? "refund_pending" : undefined,
        ),
      );
      return;
    }
    if (result.kind === "not_found" || result.kind === "invalid") {
      response.status(400).send("Stripe checkout session did not match an order.");
      return;
    }
    const tranId = session.metadata?.tranId ?? "";
    response.redirect(303, getReturnUrl("fail", tranId, ""));
  } catch (error: unknown) {
    console.error("Could not verify Stripe checkout return:", error);
    response.status(502).send("Could not verify the payment. Please contact support.");
  }
}

export async function handleStripeCheckoutCancel(
  request: Request,
  response: Response,
): Promise<void> {
  const tranId = request.query.tranId;
  if (typeof tranId !== "string" || !/^KH\d+[a-f\d]+$/i.test(tranId) || tranId.length > 64) {
    response.status(400).send("Invalid Stripe cancellation reference.");
    return;
  }

  const [order, payment] = await Promise.all([
    OrderModel.findOne({ tranId }).lean().exec(),
    PaymentModel.findOne({ tranId, method: "Stripe" }).lean().exec(),
  ]);
  if (!order || !payment) {
    response.status(404).send("Stripe order not found.");
    return;
  }
  await markOrderPaymentFailed(tranId, "cancelled", "Stripe");
  const latest = await getOrderForPaymentResult(tranId);
  if (latest?.paymentStatus === "paid" || latest?.paymentStatus === "refund_pending") {
    response.redirect(
      303,
      getReturnUrl(
        "success",
        tranId,
        order.batchId.toString(),
        latest.paymentStatus === "refund_pending" ? "refund_pending" : undefined,
      ),
    );
    return;
  }
  response.redirect(303, getReturnUrl("cancel", tranId, order.batchId.toString()));
}
