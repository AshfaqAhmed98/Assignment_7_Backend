import { Router } from "express";
import {
  getDashboardOverview,
  getMyOrders,
  getMyPayments,
} from "./dashboard.controller.js";

export const dashboardRoute = Router();

dashboardRoute.get("/overview", getDashboardOverview);
dashboardRoute.get("/orders", getMyOrders);
dashboardRoute.get("/payments", getMyPayments);
