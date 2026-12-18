import { Router } from "express";
import {
  verifyToken,
  verifyUser,
  verifyVerifiedOperator,
} from "../../middleware/auth.middleware.js";
import {
  postBatchDescription,
  postHarvestAssistantMessage,
} from "./ai.controller.js";

export const aiRoute = Router();

aiRoute.post("/harvest-assistant", verifyToken, verifyUser, postHarvestAssistantMessage);
aiRoute.post("/batch-description", verifyToken, verifyVerifiedOperator, postBatchDescription);
