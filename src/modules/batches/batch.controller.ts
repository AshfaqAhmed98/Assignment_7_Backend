import type { Request, Response } from "express";
import {
  getBatchDetails,
  getFeaturedOpenBatches,
  getOpenBatches,
} from "./batch.service.js";

export async function listOpenBatches(
  _request: Request,
  response: Response,
): Promise<void> {
  const batches = await getOpenBatches();
  response.json({ batches });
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
