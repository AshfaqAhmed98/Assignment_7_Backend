import type { Request, Response } from "express";
import { z } from "zod";
import {
  getBatchFilterOptions,
  getBatchDetails,
  getFeaturedOpenBatches,
  getOpenBatches,
} from "./batch.service.js";

const batchListQuerySchema = z.object({
  search: z.string().trim().max(100, "Search must be 100 characters or fewer.").optional(),
  category: z.string().trim().min(1).max(100).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(["price-asc", "price-desc", "harvest-date-asc"]).optional(),
  page: z.coerce.number().int().min(1).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export async function listOpenBatches(
  request: Request,
  response: Response,
): Promise<void> {
  const parsed = batchListQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({
      message: parsed.error.issues[0]?.message ?? "Choose valid harvest filters.",
    });
    return;
  }

  const result = await getOpenBatches(parsed.data);
  response.json(result);
}

export async function listBatchFilterOptions(
  _request: Request,
  response: Response,
): Promise<void> {
  response.json({ filters: await getBatchFilterOptions() });
}

export async function listFeaturedOpenBatches(
  _request: Request,
  response: Response,
): Promise<void> {
  const batches = await getFeaturedOpenBatches();
  response.json({ batches });
}

export async function showBatchDetails(
  request: Request<{ id: string }>,
  response: Response,
): Promise<void> {
  const batch = await getBatchDetails(request.params.id);
  if (!batch) {
    response.status(404).json({ message: "Harvest batch not found." });
    return;
  }

  response.json({ batch });
}
