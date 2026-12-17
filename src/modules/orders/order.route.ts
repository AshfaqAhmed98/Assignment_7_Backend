import { Router } from "express";
import { createOrder, getMyOrderByTransaction } from "./order.controller.js";

export const orderRoute = Router();

orderRoute.post("/", createOrder);
orderRoute.get("/:tranId", getMyOrderByTransaction);
