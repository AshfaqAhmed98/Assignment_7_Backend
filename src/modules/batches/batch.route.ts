import { Router } from "express";
import { listLatestOpenBatches } from "./batch.controller.js";

export const batchRoute = Router();

batchRoute.get("/", listLatestOpenBatches);
