import { Router } from "express";
import { verifyToken, verifyUser } from "../../middleware/auth.middleware.js";
import { createOrder, getMyOrderByTransaction } from "./order.controller.js";

export const orderRoute = Router();

orderRoute.use(verifyToken, verifyUser);
orderRoute.post("/", createOrder);
orderRoute.get("/:tranId", getMyOrderByTransaction);
