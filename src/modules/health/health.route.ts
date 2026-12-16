import { Router } from "express";
import { getHealth } from "./health.controller";

export const healthRoute = Router();

healthRoute.get("/", getHealth);
