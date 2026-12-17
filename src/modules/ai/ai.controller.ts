import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { auth } from "../../auth.js";
import { answerHarvestAssistant } from "./ai.service.js";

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

export async function postHarvestAssistantMessage(
  request: Request,
  response: Response,
): Promise<void> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ message: "Sign in as a buyer to use the Harvest Assistant." });
    return;
  }
  if (session.user.role !== "user") {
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
  if (result.kind === "not_configured") {
    response.status(503).json({
      message: "The Harvest Assistant is not configured yet. Please try again later.",
    });
    return;
  }
  if (result.kind === "quota") {
    response.status(429).json({
      message: "The AI assistant has reached its usage limit. Please try again later.",
    });
    return;
  }
  if (result.kind === "model_unavailable") {
    response.status(503).json({
      message: "The configured Gemini model was not found. Set GEMINI_MODEL to a supported model and restart the backend.",
    });
    return;
  }
  if (result.kind === "unavailable") {
    response.status(502).json({
      message: "The Harvest Assistant is temporarily unavailable. Please try again soon.",
    });
    return;
  }

  response.json({ answer: result.answer });
}
