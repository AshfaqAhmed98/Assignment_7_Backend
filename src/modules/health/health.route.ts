import { Router } from "express";
import { getHealth } from "./health.controller.js";

export const healthRoute = Router();

healthRoute.get("/", getHealth);
