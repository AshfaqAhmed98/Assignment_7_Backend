import { Router } from "express";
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
dashboardRoute.get("/overview", getDashboardOverview);
dashboardRoute.get("/orders", getMyOrders);
dashboardRoute.get("/payments", getMyPayments);

dashboardRoute.get("/operator/overview", getOperatorDashboardOverview);
dashboardRoute.get("/operator/crops", getOperatorCrops);
dashboardRoute.get("/operator/batches", getOperatorBatchList);
dashboardRoute.post("/operator/batches", createOperatorBatchHandler);
dashboardRoute.get(
  "/operator/batches/:id/orders",
  getOperatorBatchOrdersHandler,
);
dashboardRoute.patch("/operator/batches/:id/status", updateOperatorBatchStatusHandler);
dashboardRoute.patch("/operator/batches/:id", updateOperatorBatchHandler);
dashboardRoute.delete("/operator/batches/:id", deleteOperatorBatchHandler);
