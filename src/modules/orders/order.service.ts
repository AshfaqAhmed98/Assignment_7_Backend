import { randomBytes } from "node:crypto";
import type { HydratedDocument } from "mongoose";
import { z } from "zod";
import { BatchModel } from "../batches/batch.model.js";
import { env } from "../../config/env.js";
import { PaymentModel, type PaymentMethod } from "../payments/payment.model.js";
import { OrderModel, type HarvestOrder } from "./order.model.js";
import { createStripeCheckoutSession } from "../payments/stripe.service.js";

export type NewOrderInput = {
  batchId: string;
  quantityKg: number;
  phone: string;
  deliveryDistrict: string;
  deliveryAddress: string;
};

export type BuyerIdentity = {
  id: string;
  name: string;
  email: string;
};

const gatewayResponseSchema = z.object({
  status: z.string().optional(),
  GatewayPageURL: z.string().optional(),
  failedreason: z.string().optional(),
});

export class OrderRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "OrderRequestError";
  }
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function createPendingOrder(
  buyer: BuyerIdentity,
  input: NewOrderInput,
  paymentMethod: PaymentMethod,
): Promise<HydratedDocument<HarvestOrder>> {
  const batch = await BatchModel.findById(input.batchId).lean().exec();
  if (
    !batch ||
    batch.status !== "open" ||
    batch.isDemo ||
    batch.availableKg <= 0
  ) {
    throw new OrderRequestError("This harvest is no longer open for pre-orders.", 404);
  }
  if (!batch.operatorEmail) {
    throw new OrderRequestError(
      "Seller contact details are unavailable for this harvest. Please contact support.",
      409,
    );
  }

  const minimumOrderKg = batch.minimumOrderKg ?? 1;
  if (!Number.isSafeInteger(input.quantityKg)) {
    throw new OrderRequestError("Quantity must be a whole number of kilograms.", 400);
  }
  if (input.quantityKg < minimumOrderKg) {
    throw new OrderRequestError(`The minimum order is ${minimumOrderKg} kg.`, 400);
  }
  if (input.quantityKg > batch.availableKg) {
    throw new OrderRequestError(
      `Only ${batch.availableKg} kg are currently available.`,
      409,
    );
  }

  const subtotalAmount = roundMoney(input.quantityKg * batch.pricePerKg);
  const deliveryCharge = roundMoney(batch.deliveryCharge ?? 0);
  const totalAmount = roundMoney(subtotalAmount + deliveryCharge);
  const tranId = `KH${Date.now()}${randomBytes(5).toString("hex")}`;

  const order = await OrderModel.create({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    batchImageUrl: batch.imageUrl,
    farmName: batch.farmName,
    operatorEmail: batch.operatorEmail ?? "",
    harvestDate: batch.harvestDate,
    buyerId: buyer.id,
    buyerName: buyer.name,
    buyerEmail: buyer.email,
    phone: input.phone.trim(),
    deliveryDistrict: input.deliveryDistrict.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    quantityKg: input.quantityKg,
    pricePerKg: batch.pricePerKg,
    subtotalAmount,
    deliveryCharge,
    totalAmount,
    tranId,
    status: "pending",
    paymentStatus: "unpaid",
  });

  try {
    await PaymentModel.create({
      orderId: order._id,
      buyerId: buyer.id,
      buyerEmail: buyer.email,
      operatorEmail: batch.operatorEmail ?? "",
      batchId: batch._id,
      batchTitle: batch.title,
      cropName: batch.cropName,
      amount: totalAmount,
      currency: "BDT",
      tranId,
      method: paymentMethod,
      status: "PENDING",
    });
  } catch (error: unknown) {
    await OrderModel.deleteOne({ _id: order._id }).exec();
    throw error;
  }

  return order;
}

function getGatewayUrl(): string {
  return env.sslCommerzIsLive
    ? "https://securepay.sslcommerz.com/gwprocess/v4/api.php"
    : "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";
}

function getPaymentResultUrl(result: "success" | "failed" | "cancelled", tranId: string) {
  const frontendOrigin = env.clientUrls[0];
  return `${frontendOrigin}/payment/return?status=${result}&tranId=${encodeURIComponent(tranId)}`;
}

export async function startSslCommerzPayment(
  order: HarvestOrder,
): Promise<string> {
  if (!env.sslCommerzStoreId || !env.sslCommerzStorePassword || !env.publicApiUrl) {
    throw new Error(
      "SSLCommerz is not configured. Set its store credentials and PUBLIC_API_URL.",
    );
  }

  const callbackBaseUrl = `${env.publicApiUrl}/api/payments/sslcommerz`;
  const fields = new URLSearchParams({
    store_id: env.sslCommerzStoreId,
    store_passwd: env.sslCommerzStorePassword,
    total_amount: order.totalAmount.toFixed(2),
    currency: "BDT",
    tran_id: order.tranId,
    success_url: `${callbackBaseUrl}/success`,
    fail_url: `${callbackBaseUrl}/fail`,
    cancel_url: `${callbackBaseUrl}/cancel`,
    ipn_url: `${callbackBaseUrl}/ipn`,
    cus_name: order.buyerName.slice(0, 50),
    cus_email: order.buyerEmail,
    cus_add1: order.deliveryAddress.slice(0, 100),
    cus_city: order.deliveryDistrict.slice(0, 50),
    cus_postcode: "0000",
    cus_country: "Bangladesh",
    cus_phone: order.phone.slice(0, 20),
    shipping_method: "YES",
    ship_name: order.buyerName.slice(0, 50),
    ship_add1: order.deliveryAddress.slice(0, 100),
    ship_city: order.deliveryDistrict.slice(0, 50),
    ship_postcode: "0000",
    ship_country: "Bangladesh",
    product_name: order.batchTitle,
    product_category: "Agricultural produce",
    product_profile: "physical-goods",
  });

  const response = await fetch(getGatewayUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: fields,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`SSLCommerz returned HTTP ${response.status}.`);
  }

  const parsedResult = gatewayResponseSchema.safeParse(await response.json());
  if (!parsedResult.success) {
    throw new Error("SSLCommerz returned an invalid checkout response.");
  }
  const result = parsedResult.data;
  if (result.status !== "SUCCESS" || !result.GatewayPageURL) {
    throw new Error(result.failedreason || "SSLCommerz did not return a payment URL.");
  }

  const paymentUrl = new URL(result.GatewayPageURL);
  const allowedHosts = ["sandbox.sslcommerz.com", "securepay.sslcommerz.com"];
  if (paymentUrl.protocol !== "https:" || !allowedHosts.includes(paymentUrl.hostname)) {
    throw new Error("SSLCommerz returned an unexpected payment URL.");
  }

  return paymentUrl.toString();
}

export async function startStripePayment(
  order: HarvestOrder,
): Promise<string> {
  if (!env.publicApiUrl || !env.clientUrls[0]) {
    throw new Error("Stripe checkout requires PUBLIC_API_URL and CLIENT_URLS.");
  }
  return createStripeCheckoutSession(order);
}

export async function markOrderPaymentFailed(
  tranId: string,
  paymentStatus: "failed" | "cancelled",
  paymentMethod: PaymentMethod = "SSLCommerz",
): Promise<void> {
  const status = paymentStatus === "cancelled" ? "CANCELLED" : "FAILED";
  await Promise.all([
    OrderModel.updateOne(
      { tranId, paymentStatus: "unpaid" },
      {
        $set: {
          paymentStatus,
          status: paymentStatus,
        },
      },
    ).exec(),
    PaymentModel.updateOne(
      { tranId, method: paymentMethod, status: "PENDING" },
      { $set: { status } },
    ).exec(),
  ]);
}

export async function getBuyerOrderByTranId(buyerId: string, tranId: string) {
  const order = await OrderModel.findOne({ buyerId, tranId })
    .select("batchId batchTitle quantityKg totalAmount tranId status paymentStatus")
    .lean()
    .exec();
  if (!order) return null;

  return {
    batchId: order.batchId.toString(),
    batchTitle: order.batchTitle,
    quantityKg: order.quantityKg,
    totalAmount: order.totalAmount,
    tranId: order.tranId,
    status: order.status,
    paymentStatus: order.paymentStatus,
  };
}

export async function submitBuyerOrderReview(
  buyerId: string,
  tranId: string,
  review: { rating: number; comment: string },
) {
  const order = await OrderModel.findOne({ buyerId, tranId })
    .select("_id status paymentStatus review")
    .lean()
    .exec();
  if (!order) return { kind: "not_found" as const };
  if (order.status !== "delivered" || order.paymentStatus !== "paid") {
    return { kind: "not_delivered" as const };
  }
  if (order.review) return { kind: "already_reviewed" as const };

  const createdAt = new Date();
  const result = await OrderModel.updateOne(
    {
      _id: order._id,
      buyerId,
      status: "delivered",
      paymentStatus: "paid",
      review: { $exists: false },
    },
    {
      $set: {
        review: {
          ...review,
          createdAt,
        },
      },
    },
  ).exec();
  if (result.modifiedCount !== 1) return { kind: "already_reviewed" as const };
  return {
    kind: "created" as const,
    review: { ...review, createdAt: createdAt.toISOString() },
  };
}

export async function getBuyerOrderInvoice(buyerId: string, tranId: string) {
  const order = await OrderModel.findOne({ buyerId, tranId }).lean().exec();
  if (!order) return { kind: "not_found" as const };
  if (order.paymentStatus !== "paid") return { kind: "not_paid" as const };

  return {
    kind: "ready" as const,
    invoice: {
      tranId: order.tranId,
      batchTitle: order.batchTitle,
      farmName: order.farmName,
      buyerName: order.buyerName,
      buyerEmail: order.buyerEmail,
      phone: order.phone,
      deliveryDistrict: order.deliveryDistrict,
      deliveryAddress: order.deliveryAddress,
      quantityKg: order.quantityKg,
      pricePerKg: order.pricePerKg,
      subtotalAmount: order.subtotalAmount,
      deliveryCharge: order.deliveryCharge,
      totalAmount: order.totalAmount,
      createdAt: order.createdAt,
    },
  };
}

export async function getOrderForPaymentResult(tranId: string) {
  const order = await OrderModel.findOne({ tranId })
    .select("batchId status paymentStatus")
    .lean()
    .exec();
  return order
    ? {
        batchId: order.batchId.toString(),
        status: order.status,
        paymentStatus: order.paymentStatus,
      }
    : null;
}
