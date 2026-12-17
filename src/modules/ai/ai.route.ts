import { Router } from "express";
import { postHarvestAssistantMessage } from "./ai.controller.js";

export const aiRoute = Router();

aiRoute.post("/harvest-assistant", postHarvestAssistantMessage);
