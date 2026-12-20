import { env } from "../../config/env.js";
import { PaymentModel, type PaymentMethod } from "./payment.model.js";
import { OrderModel, type HarvestOrder } from "../orders/order.model.js";
import { BatchModel } from "../batches/batch.model.js";
import type Stripe from "stripe";
import { z } from "zod";

const validationResponseSchema = z.object({
  status: z.string().optional(),
  val_id: z.string().optional(),
  tran_id: z.string().optional(),
  amount: z.union([z.string(), z.number()]).optional(),
  currency: z.string().optional(),
  card_type: z.string().optional(),
});

export type SslCommerzValidation = {
  valId: string;
  currency: "BDT";
  cardType?: string;
};

function getValidationUrl(): string {
  return env.sslCommerzIsLive
    ? "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php";
}

export async function validateSslCommerzPayment(
  order: HarvestOrder,
  validationId: string,
): Promise<SslCommerzValidation | null> {
  if (!env.sslCommerzStoreId || !env.sslCommerzStorePassword) {
    throw new Error("SSLCommerz credentials are not configured.");
  }

  const query = new URLSearchParams({
    val_id: validationId,
    store_id: env.sslCommerzStoreId,
    store_passwd: env.sslCommerzStorePassword,
    format: "json",
  });
  const response = await fetch(`${getValidationUrl()}?${query}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`SSLCommerz validation returned HTTP ${response.status}.`);
  }

  const parsed = validationResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    return null;
  }
  const result = parsed.data;
  const isValid =
    (result.status === "VALID" || result.status === "VALIDATED") &&
    result.val_id === validationId &&
    result.tran_id === order.tranId &&
    result.currency === "BDT" &&
    Number.isFinite(Number(result.amount)) &&
    Math.abs(Number(result.amount) - order.totalAmount) < 0.01;
  return isValid
    ? {
        valId: validationId,
        currency: "BDT",
        ...(result.card_type ? { cardType: result.card_type } : {}),
      }
    : null;
}

export async function markOrderPaid(
  tranId: string,
  paymentMethod: PaymentMethod = "SSLCommerz",
  validation?: SslCommerzValidation,
): Promise<"paid" | "refund_pending"> {
  const order = await OrderModel.findOne({ tranId }).lean().exec();
  if (!order) throw new Error("Order for validated payment was not found.");
  const payment = await PaymentModel.findOne({ tranId, method: paymentMethod }).lean().exec();
  if (!payment) throw new Error(`Payment record for ${paymentMethod} was not found.`);
  const validationFields = validation
    ? {
        valId: validation.valId,
        currency: validation.currency,
        ...(validation.cardType ? { cardType: validation.cardType } : {}),
      }
    : {};

  const markForRefund = async () => {
    await Promise.all([
      OrderModel.updateOne(
        { tranId },
        { $set: { status: "cancelled", paymentStatus: "refund_pending" } },
      ).exec(),
      PaymentModel.updateOne(
        { tranId, method: paymentMethod },
        { $set: { status: "VALID", ...validationFields } },
      ).exec(),
    ]);
    return "refund_pending" as const;
  };

  if (order.status === "cancelled" || order.paymentStatus === "refund_pending") {
    return markForRefund();
  }

  if (order.paymentStatus === "paid") {
    await PaymentModel.updateOne(
      { tranId, method: paymentMethod, status: { $ne: "REFUND_PENDING" } },
      { $set: { status: "VALID", ...validationFields } },
    ).exec();
    return "paid";
  }

  const claimed = await OrderModel.updateOne(
    {
      tranId,
      status: "pending",
      paymentStatus: "unpaid",
    },
    { $set: { status: "confirmed", paymentStatus: "paid" } },
  ).exec();
  if (claimed.modifiedCount !== 1) {
    const currentOrder = await OrderModel.findOne({ tranId }).lean().exec();
    if (currentOrder?.paymentStatus === "paid") {
      await PaymentModel.updateOne(
        { tranId, method: paymentMethod, status: { $ne: "REFUND_PENDING" } },
        { $set: { status: "VALID", ...validationFields } },
      ).exec();
      return "paid";
    }
    return markForRefund();
  }

  const updatedBatch = await BatchModel.findOneAndUpdate(
    {
      _id: order.batchId,
      status: "open",
      availableKg: { $gte: order.quantityKg },
    },
    { $inc: { availableKg: -order.quantityKg } },
    { new: true },
  ).exec();
  if (!updatedBatch) {
    return markForRefund();
  }

  await PaymentModel.updateOne(
    { tranId, method: paymentMethod, status: { $ne: "REFUND_PENDING" } },
    { $set: { status: "VALID", ...validationFields } },
  ).exec();

  return "paid";
}

export async function settleStripeCheckoutSession(
  session: Stripe.Checkout.Session,
): Promise<
  | { kind: "not_found" }
  | { kind: "invalid" }
  | { kind: "not_paid" }
  | { kind: "settled"; result: "paid" | "refund_pending"; tranId: string; batchId: string }
> {
  const tranId = session.metadata?.tranId;
  if (!tranId || session.client_reference_id !== tranId) return { kind: "invalid" };

  const [order, payment] = await Promise.all([
    OrderModel.findOne({ tranId }).lean().exec(),
    PaymentModel.findOne({ tranId, method: "Stripe" }).lean().exec(),
  ]);
  if (!order) return { kind: "not_found" };
  if (
    !payment ||
    payment.providerSessionId !== session.id ||
    session.mode !== "payment" ||
    session.currency !== "bdt" ||
    session.amount_total !== Math.round(order.totalAmount * 100)
  ) {
    return { kind: "invalid" };
  }
  if (session.payment_status !== "paid") return { kind: "not_paid" };

  const result = await markOrderPaid(tranId, "Stripe");
  return { kind: "settled", result, tranId, batchId: order.batchId.toString() };
}
