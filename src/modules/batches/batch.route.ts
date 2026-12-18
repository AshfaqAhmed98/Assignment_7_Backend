import { Router } from "express";
import {
  listBatchFilterOptions,
  listFeaturedOpenBatches,
  listOpenBatches,
  showBatchDetails,
} from "./batch.controller.js";

export const batchRoute = Router();

batchRoute.get("/filters", listBatchFilterOptions);
batchRoute.get("/featured", listFeaturedOpenBatches);
batchRoute.get("/", listOpenBatches);
batchRoute.get("/:id", showBatchDetails);
