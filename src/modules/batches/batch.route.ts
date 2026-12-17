import { Router } from "express";
import {
  listFeaturedOpenBatches,
  listOpenBatches,
} from "./batch.controller.js";

export const batchRoute = Router();

batchRoute.get("/featured", listFeaturedOpenBatches);
batchRoute.get("/", listOpenBatches);
