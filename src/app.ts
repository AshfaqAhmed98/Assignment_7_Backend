import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { aiRoute } from "./modules/ai/ai.route.js";
import { batchRoute } from "./modules/batches/batch.route.js";
import { cropRoute } from "./modules/crops/crop.route.js";
import { dashboardRoute } from "./modules/dashboard/dashboard.route.js";
import { healthRoute } from "./modules/health/health.route.js";
import { orderRoute } from "./modules/orders/order.route.js";
import { handleStripeWebhook } from "./modules/payments/payment.controller.js";
import { paymentRoute } from "./modules/payments/payment.route.js";

const app = express();

app.use(
  cors({
    origin: env.clientUrls,
    credentials: true,
  }),
);
app.use(async (_request, _response, next) => {
  try {
    await connectDatabase();
    next();
  } catch (error) {
    next(error);
  }
});
app.all("/api/auth/*splat", toNodeHandler(auth));
app.post(
  "/api/payments/stripe/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  handleStripeWebhook,
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));

app.use("/api/health", healthRoute);
app.use("/api/ai", aiRoute);
app.use("/api/batches", batchRoute);
app.use("/api/crops", cropRoute);
app.use("/api/dashboard", dashboardRoute);
app.use("/api/orders", orderRoute);
app.use("/api/payments", paymentRoute);

app.use((request, response) => {
  response.status(404).json({
    message: `Route ${request.originalUrl} was not found.`,
  });
});

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.too.large"
  ) {
    response.status(413).json({ message: "Images must be 5 MB or smaller." });
    return;
  }
  console.error("Unhandled request error:", error);
  response.status(500).json({ message: "Internal server error." });
};

app.use(errorHandler);

export default app;
