import { Router } from "express";
import { verifyToken, verifyUser } from "../../middleware/auth.middleware.js";
import {
  createMyOrderReview,
  createOrder,
  downloadMyOrderInvoice,
  getMyOrderByTransaction,
} from "./order.controller.js";

export const orderRoute = Router();

orderRoute.use(verifyToken, verifyUser);
orderRoute.post("/", createOrder);
orderRoute.post("/:tranId/review", createMyOrderReview);
orderRoute.get("/:tranId/invoice", downloadMyOrderInvoice);
orderRoute.get("/:tranId", getMyOrderByTransaction);
