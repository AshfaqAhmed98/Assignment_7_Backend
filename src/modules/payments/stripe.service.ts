import Stripe from "stripe";
import { env } from "../../config/env.js";
import type { HarvestOrder } from "../orders/order.model.js";
import { PaymentModel } from "./payment.model.js";

let stripeClient: Stripe | null = null;

export function getStripeClient(): Stripe {
  if (!env.stripeSecretKey) {
    throw new Error("Stripe test credentials are not configured.");
  }
  if (!stripeClient) {
    stripeClient = new Stripe(env.stripeSecretKey, { timeout: 15_000 });
  }
  return stripeClient;
}

export async function createStripeCheckoutSession(order: HarvestOrder): Promise<string> {
  if (!env.publicApiUrl) {
    throw new Error("Stripe checkout requires PUBLIC_API_URL.");
  }
  const amountInPaisa = Math.round(order.totalAmount * 100);
  if (!Number.isSafeInteger(amountInPaisa) || amountInPaisa < 1) {
    throw new Error("The order total is not a valid Stripe amount.");
  }

  const session = await getStripeClient().checkout.sessions.create({
    mode: "payment",
    allowed_payment_method_types: ["card"],
    client_reference_id: order.tranId,
    customer_email: order.buyerEmail,
    line_items: [
      {
        price_data: {
          currency: "bdt",
          unit_amount: amountInPaisa,
          product_data: {
            name: order.batchTitle,
            description: `${order.quantityKg} kg harvest, including delivery`,
          },
        },
        quantity: 1,
      },
    ],
    metadata: { tranId: order.tranId },
    success_url: `${env.publicApiUrl}/api/payments/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.publicApiUrl}/api/payments/stripe/cancel?tranId=${encodeURIComponent(order.tranId)}`,
  });

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL.");
  }
  const checkoutUrl = new URL(session.url);
  if (checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== "checkout.stripe.com") {
    throw new Error("Stripe returned an unexpected checkout URL.");
  }

  const result = await PaymentModel.updateOne(
    { tranId: order.tranId, method: "Stripe", status: "PENDING" },
    { $set: { providerSessionId: session.id } },
  ).exec();
  if (result.modifiedCount !== 1) {
    throw new Error("Could not save the Stripe checkout session.");
  }

  return checkoutUrl.toString();
}
