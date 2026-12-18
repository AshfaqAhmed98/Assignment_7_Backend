import { Router } from "express";
import { verifyToken, verifyUser } from "../../middleware/auth.middleware.js";
import { postHarvestAssistantMessage } from "./ai.controller.js";

export const aiRoute = Router();

aiRoute.post("/harvest-assistant", verifyToken, verifyUser, postHarvestAssistantMessage);
