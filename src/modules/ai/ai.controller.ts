import type { Request, Response } from "express";
import { z } from "zod";
import {
  answerHarvestAssistant,
  generateBatchDescription,
} from "./ai.service.js";

const messageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    text: z.string().trim().min(1).max(500),
  })
  .strict();

const requestSchema = z
  .object({
    messages: z.array(messageSchema).min(1).max(8),
  })
  .strict()
  .refine((value) => value.messages[value.messages.length - 1]?.role === "user", {
    message: "Your latest message must be a question.",
    path: ["messages"],
  });

const batchDescriptionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  cropName: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  harvestDate: z.string().date(),
}).strict();

function respondWithAiError(
  response: Response,
  kind: "not_configured" | "quota" | "model_unavailable" | "unavailable",
  feature: string,
) {
  if (kind === "not_configured") {
    response.status(503).json({ message: `${feature} is not configured yet. Please try again later.` });
  } else if (kind === "quota") {
    response.status(429).json({ message: "The AI feature has reached its usage limit. Please try again later." });
  } else if (kind === "model_unavailable") {
    response.status(503).json({
      message: "The configured Gemini model was not found. Set GEMINI_MODEL to a supported model and restart the backend.",
    });
  } else {
    response.status(502).json({ message: `${feature} is temporarily unavailable. Please try again soon.` });
  }
}

export async function postHarvestAssistantMessage(
  request: Request,
  response: Response,
): Promise<void> {
  if (!request.user) {
    response.status(401).json({ message: "A valid Bearer token is required." });
    return;
  }
  if (request.user.role !== "user") {
    response.status(403).json({ message: "The Harvest Assistant is available to buyer accounts." });
    return;
  }

  const parsed = requestSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      message: parsed.error.issues[0]?.message ?? "Enter a valid question.",
    });
    return;
  }

  const result = await answerHarvestAssistant(parsed.data.messages);
  if (result.kind !== "ok") {
    respondWithAiError(response, result.kind, "Harvest Assistant");
    return;
  }

  response.json({ answer: result.answer });
}

export async function postBatchDescription(
  request: Request,
  response: Response,
): Promise<void> {
  if (!request.user || request.user.role !== "operator" || request.user.isVerified !== true) {
    response.status(403).json({ message: "Only verified operators can generate batch descriptions." });
    return;
  }

  const parsed = batchDescriptionSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      message: parsed.error.issues[0]?.message ?? "Enter valid batch details.",
    });
    return;
  }

  const result = await generateBatchDescription(parsed.data);
  if (result.kind !== "ok") {
    respondWithAiError(response, result.kind, "Batch description generator");
    return;
  }
  response.json({ description: result.answer });
}
