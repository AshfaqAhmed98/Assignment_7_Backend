import { Router } from "express";
import {
  verifyOperator,
  verifyToken,
  verifyUser,
  verifyVerifiedOperator,
} from "../../middleware/auth.middleware.js";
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

dashboardRoute.use("/admin", adminRoute);
dashboardRoute.get("/overview", verifyToken, verifyUser, getDashboardOverview);
dashboardRoute.get("/orders", verifyToken, verifyUser, getMyOrders);
dashboardRoute.get("/payments", verifyToken, verifyUser, getMyPayments);

dashboardRoute.get("/operator/overview", verifyToken, verifyOperator, getOperatorDashboardOverview);
dashboardRoute.get("/operator/crops", verifyToken, verifyOperator, getOperatorCrops);
dashboardRoute.get("/operator/batches", verifyToken, verifyOperator, getOperatorBatchList);
dashboardRoute.post("/operator/batches", verifyToken, verifyVerifiedOperator, createOperatorBatchHandler);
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
