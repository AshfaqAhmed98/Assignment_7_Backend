import type { Request, Response } from "express";
import { getLatestOpenBatches } from "./batch.service.js";

export async function listLatestOpenBatches(
  _request: Request,
  response: Response,
): Promise<void> {
  const batches = await getLatestOpenBatches();
  response.json({ batches });
}
