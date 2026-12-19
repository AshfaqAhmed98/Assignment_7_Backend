import express from "express";
import { Router } from "express";
import {
  verifyOperator,
  verifyToken,
  verifyUser,
  verifyVerifiedOperator,
} from "../../middleware/auth.middleware.js";
import { uploadImageHandler } from "../images/image.controller.js";
import { adminRoute } from "./admin.route.js";
import {
  getDashboardOverview,
  getMyOrders,
  getMyPayments,
  getOperatorBatchList,
  getOperatorBatchOrdersHandler,
  getOperatorCrops,
  getOperatorDashboardOverview,
  createOperatorBatchHandler,
  deleteOperatorBatchHandler,
  updateOperatorBatchHandler,
  updateOperatorBatchStatusHandler,
} from "./dashboard.controller.js";

export const dashboardRoute = Router();

const parseImageUpload = express.raw({
  type: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  limit: "5mb",
});

dashboardRoute.use("/admin", adminRoute);
dashboardRoute.post("/profile/photo", verifyToken, parseImageUpload, uploadImageHandler);
dashboardRoute.get("/overview", verifyToken, verifyUser, getDashboardOverview);
dashboardRoute.get("/orders", verifyToken, verifyUser, getMyOrders);
dashboardRoute.get("/payments", verifyToken, verifyUser, getMyPayments);

dashboardRoute.get("/operator/overview", verifyToken, verifyOperator, getOperatorDashboardOverview);
dashboardRoute.get("/operator/crops", verifyToken, verifyOperator, getOperatorCrops);
dashboardRoute.get("/operator/batches", verifyToken, verifyOperator, getOperatorBatchList);
dashboardRoute.post("/operator/batches", verifyToken, verifyVerifiedOperator, createOperatorBatchHandler);
dashboardRoute.post(
  "/operator/batches/photo",
  verifyToken,
  verifyVerifiedOperator,
  parseImageUpload,
  uploadImageHandler,
);
dashboardRoute.get(
  "/operator/batches/:id/orders",
  verifyToken,
  verifyOperator,
  getOperatorBatchOrdersHandler,
);
dashboardRoute.patch(
  "/operator/batches/:id/status",
  verifyToken,
  verifyVerifiedOperator,
  updateOperatorBatchStatusHandler,
);
dashboardRoute.patch(
  "/operator/batches/:id",
  verifyToken,
  verifyVerifiedOperator,
  updateOperatorBatchHandler,
);
dashboardRoute.delete(
  "/operator/batches/:id",
  verifyToken,
  verifyVerifiedOperator,
  deleteOperatorBatchHandler,
);
