import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";
import { env } from "./config/env.js";
import { healthRoute } from "./modules/health/health.route.js";

export const app = express();

app.use(
  cors({
    origin: env.clientUrls,
    credentials: true,
  }),
);
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRoute);

app.use((request, response) => {
  response.status(404).json({
    message: `Route ${request.originalUrl} was not found.`,
  });
});

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  console.error("Unhandled request error:", error);
  response.status(500).json({ message: "Internal server error." });
};

app.use(errorHandler);
