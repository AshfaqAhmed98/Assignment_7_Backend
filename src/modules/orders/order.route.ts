import { Router } from "express";
import { createOrder } from "./order.controller.js";

export const orderRoute = Router();

orderRoute.post("/", createOrder);
