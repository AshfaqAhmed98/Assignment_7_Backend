import type { Request, Response } from "express";
import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { env } from "../../config/env.js";
import {
  createPendingOrder,
  getBuyerOrderInvoice,
  getBuyerOrderByTranId,
  markOrderPaymentFailed,
  OrderRequestError,
  startStripePayment,
  startSslCommerzPayment,
  submitBuyerOrderReview,
} from "./order.service.js";

const require = createRequire(import.meta.url);
const bengaliFontPath = require.resolve(
  "@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff",
);
const latinFontPath = require.resolve(
  "@fontsource/noto-sans-bengali/files/noto-sans-bengali-latin-400-normal.woff",
);

const createOrderSchema = z.object({
  batchId: z.string().regex(/^[a-f\d]{24}$/i, "A valid harvest batch is required."),
  quantityKg: z.number().int().positive(),
  phone: z.string().trim().min(5).max(25),
  deliveryDistrict: z.string().trim().min(1).max(100),
  deliveryAddress: z.string().trim().min(5).max(500),
  paymentProvider: z.enum(["sslcommerz", "stripe"]).default("sslcommerz"),
});

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(500),
}).strict();

function writeInvoiceText(
  document: InstanceType<typeof PDFDocument>,
  value: string,
  fontSize: number,
  color: string,
): void {
  const segments = value.match(/[\u0980-\u09ff]+|[^\u0980-\u09ff]+/gu) ?? [value];
  segments.forEach((segment, index) => {
    document
      .font(/[\u0980-\u09ff]/u.test(segment) ? bengaliFontPath : latinFontPath)
      .fontSize(fontSize)
      .fillColor(color)
      .text(segment, { continued: index < segments.length - 1 });
  });
}

export async function createOrder(request: Request, response: Response): Promise<void> {
  const user = request.user;
  if (!user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return;
  }

  if (user.role !== "user") {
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

  const paymentMethod = parsed.data.paymentProvider === "stripe" ? "Stripe" : "SSLCommerz";
  const isPaymentConfigured = parsed.data.paymentProvider === "stripe"
    ? Boolean(env.stripeSecretKey && env.stripeWebhookSecret && env.publicApiUrl)
    : Boolean(env.sslCommerzStoreId && env.sslCommerzStorePassword && env.publicApiUrl);
  if (!isPaymentConfigured) {
    response.status(503).json({
      message: parsed.data.paymentProvider === "stripe"
        ? "Stripe test checkout is not configured. Set its test secret, webhook secret, and PUBLIC_API_URL."
        : "SSLCommerz is not configured yet. Please try again later.",
    });
    return;
  }

  const { paymentProvider, ...orderInput } = parsed.data;
  let order: Awaited<ReturnType<typeof createPendingOrder>>;
  try {
    order = await createPendingOrder(
      {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      orderInput,
      paymentMethod,
    );
  } catch (error: unknown) {
    if (error instanceof OrderRequestError) {
      response.status(error.statusCode).json({ message: error.message });
      return;
    }
    throw error;
  }

  try {
    const paymentUrl = paymentProvider === "stripe"
      ? await startStripePayment(order)
      : await startSslCommerzPayment(order);
    response.status(201).json({
      orderId: order._id.toString(),
      tranId: order.tranId,
      paymentProvider,
      paymentUrl,
    });
  } catch (error: unknown) {
    console.error(`Could not start ${paymentMethod} checkout:`, error);
    await markOrderPaymentFailed(order.tranId, "failed", paymentMethod);
    response.status(502).json({
      message: `Your order could not be sent to ${paymentMethod}. Please try again.`,
    });
  }
}

export async function getMyOrderByTransaction(
  request: Request,
  response: Response,
): Promise<void> {
  const user = request.user;
  if (!user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return;
  }
  if (user.role !== "user") {
    response.status(403).json({ message: "Only buyers can view buyer orders." });
    return;
  }

  const tranId = request.params.tranId;
  if (
    typeof tranId !== "string" ||
    !/^KH\d+[a-f\d]+$/i.test(tranId) ||
    tranId.length > 64
  ) {
    response.status(400).json({ message: "Enter a valid transaction ID." });
    return;
  }

  const order = await getBuyerOrderByTranId(user.id, tranId);
  if (!order) {
    response.status(404).json({ message: "Order not found." });
    return;
  }
  response.json({ order });
}

export async function createMyOrderReview(
  request: Request,
  response: Response,
): Promise<void> {
  const user = request.user;
  if (!user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return;
  }
  const tranId = request.params.tranId;
  if (typeof tranId !== "string" || !/^KH\d+[a-f\d]+$/i.test(tranId) || tranId.length > 64) {
    response.status(400).json({ message: "Enter a valid transaction ID." });
    return;
  }

  const parsed = reviewSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      message: parsed.error.issues[0]?.message ?? "Enter a rating from 1 to 5 and a short review.",
    });
    return;
  }

  const result = await submitBuyerOrderReview(user.id, tranId, parsed.data);
  if (result.kind === "not_found") {
    response.status(404).json({ message: "Order not found." });
    return;
  }
  if (result.kind === "not_delivered") {
    response.status(409).json({ message: "Reviews are available after a paid order is delivered." });
    return;
  }
  if (result.kind === "already_reviewed") {
    response.status(409).json({ message: "This order already has a review." });
    return;
  }
  response.status(201).json({ review: result.review });
}

export async function downloadMyOrderInvoice(
  request: Request,
  response: Response,
): Promise<void> {
  const user = request.user;
  if (!user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return;
  }
  const tranId = request.params.tranId;
  if (typeof tranId !== "string" || !/^KH\d+[a-f\d]+$/i.test(tranId) || tranId.length > 64) {
    response.status(400).json({ message: "Enter a valid transaction ID." });
    return;
  }

  const result = await getBuyerOrderInvoice(user.id, tranId);
  if (result.kind === "not_found") {
    response.status(404).json({ message: "Order not found." });
    return;
  }
  if (result.kind === "not_paid") {
    response.status(409).json({ message: "Invoices are available only for paid orders." });
    return;
  }

  const { invoice } = result;
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader(
    "Content-Disposition",
    `attachment; filename="KrishiHaat-invoice-${invoice.tranId}.pdf"`,
  );
  const document = new PDFDocument({ size: "A4", margin: 56 });
  document.on("error", (error: Error) => {
    console.error("Could not generate order invoice:", error);
    if (response.headersSent) {
      response.destroy(error);
    } else {
      response.status(500).json({ message: "The invoice could not be generated." });
    }
  });
  document.pipe(response);
  writeInvoiceText(document, "KrishiHaat  |  Paid order invoice", 22, "#14532d");
  document.moveDown(1.5);
  writeInvoiceText(document, "TRANSACTION", 10, "#78716c");
  writeInvoiceText(document, invoice.tranId, 13, "#1c1917");
  document.moveDown(0.5);
  writeInvoiceText(document, "DATE", 10, "#78716c");
  writeInvoiceText(
    document,
    invoice.createdAt.toLocaleDateString("en-BD", { day: "numeric", month: "long", year: "numeric" }),
    12,
    "#1c1917",
  );
  document.moveDown(1.5);
  writeInvoiceText(document, "Buyer", 14, "#14532d");
  document.moveDown(0.4);
  writeInvoiceText(document, invoice.buyerName, 11, "#1c1917");
  writeInvoiceText(document, invoice.buyerEmail, 11, "#1c1917");
  writeInvoiceText(document, invoice.phone, 11, "#1c1917");
  writeInvoiceText(document, invoice.deliveryAddress, 11, "#1c1917");
  writeInvoiceText(document, invoice.deliveryDistrict, 11, "#1c1917");
  document.moveDown(1.5);
  writeInvoiceText(document, "Harvest", 14, "#14532d");
  document.moveDown(0.4);
  writeInvoiceText(document, invoice.batchTitle, 11, "#1c1917");
  writeInvoiceText(document, `Farm: ${invoice.farmName}`, 11, "#1c1917");
  writeInvoiceText(document, `Quantity: ${invoice.quantityKg} kg`, 11, "#1c1917");
  writeInvoiceText(document, `Price: BDT ${invoice.pricePerKg.toFixed(2)} per kg`, 11, "#1c1917");
  document.moveDown(1.5);
  document.moveTo(56, document.y).lineTo(539, document.y).strokeColor("#d6d3d1").stroke();
  document.moveDown(0.8);
  writeInvoiceText(document, `Harvest subtotal: BDT ${invoice.subtotalAmount.toFixed(2)}`, 11, "#44403c");
  writeInvoiceText(document, `Delivery charge: BDT ${invoice.deliveryCharge.toFixed(2)}`, 11, "#44403c");
  document.moveDown(0.5);
  writeInvoiceText(document, `Total paid: BDT ${invoice.totalAmount.toFixed(2)}`, 16, "#14532d");
  document.moveDown(2);
  writeInvoiceText(document, "Thank you for supporting local farmers through KrishiHaat.", 9, "#78716c");
  document.end();
}
