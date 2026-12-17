import { env } from "../../config/env.js";
import { PaymentModel } from "./payment.model.js";
import { OrderModel, type HarvestOrder } from "../orders/order.model.js";
import { z } from "zod";

const validationResponseSchema = z.object({
  status: z.string().optional(),
  tran_id: z.string().optional(),
  amount: z.union([z.string(), z.number()]).optional(),
  currency: z.string().optional(),
});

function getValidationUrl(): string {
  return env.sslCommerzIsLive
    ? "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php";
}

export async function validateSslCommerzPayment(
  order: HarvestOrder,
  validationId: string,
): Promise<boolean> {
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
    return false;
  }
  const result = parsed.data;
  return (
    (result.status === "VALID" || result.status === "VALIDATED") &&
    result.tran_id === order.tranId &&
    result.currency === "BDT" &&
    Number.isFinite(Number(result.amount)) &&
    Math.abs(Number(result.amount) - order.totalAmount) < 0.01
  );
}

export async function markOrderPaid(tranId: string): Promise<void> {
  await Promise.all([
    OrderModel.updateOne(
      { tranId, paymentStatus: { $ne: "paid" } },
      { $set: { status: "confirmed", paymentStatus: "paid" } },
    ).exec(),
    PaymentModel.updateOne(
      { tranId, status: { $ne: "VALID" } },
      { $set: { status: "VALID" } },
    ).exec(),
  ]);
}
