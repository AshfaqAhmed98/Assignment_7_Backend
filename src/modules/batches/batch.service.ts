import { BatchModel } from "./batch.model.js";
import mongoose from "mongoose";

async function findOpenBatches(featuredOnly: boolean) {
  const query = featuredOnly
    ? { status: "open", availableKg: { $gt: 0 } }
    : { status: "open" };
  let request = BatchModel.find(query)
    .sort({ createdAt: -1 })
    .select(
      "_id title cropName imageUrl district harvestDate pricePerKg availableKg farmName isDemo",
    )
    .lean();

  if (featuredOnly) {
    request = request.limit(6);
  }

  const batches = await request.exec();

  return batches.map((batch) => ({
    id: batch._id.toString(),
    title: batch.title,
    cropName: batch.cropName,
    imageUrl: batch.imageUrl,
    district: batch.district,
    harvestDate: batch.harvestDate.toISOString(),
    pricePerKg: batch.pricePerKg,
    availableKg: batch.availableKg,
    farmName: batch.farmName,
    isDemo: batch.isDemo ?? false,
  }));
}

export function getOpenBatches() {
  return findOpenBatches(false);
}

export function getFeaturedOpenBatches() {
  return findOpenBatches(true);
}

export async function getBatchDetails(id: string) {
  if (!mongoose.isValidObjectId(id)) {
    return null;
  }

  const batch = await BatchModel.findById(id)
    .select(
      "_id title cropName category description imageUrl district harvestDate pricePerKg availableKg totalKg minimumOrderKg deliveryCharge farmName operatorName status isDemo",
    )
    .lean()
    .exec();

  if (!batch) {
    return null;
  }

  return {
    id: batch._id.toString(),
    title: batch.title,
    cropName: batch.cropName,
    category: batch.category ?? "Produce",
    description: batch.description ?? "",
    imageUrl: batch.imageUrl,
    district: batch.district,
    harvestDate: batch.harvestDate.toISOString(),
    pricePerKg: batch.pricePerKg,
    availableKg: batch.availableKg,
    totalKg: batch.totalKg ?? batch.availableKg,
    minimumOrderKg: batch.minimumOrderKg ?? 1,
    deliveryCharge: batch.deliveryCharge ?? 0,
    farmName: batch.farmName,
    operatorName: batch.operatorName ?? batch.farmName,
    status: batch.status,
    isDemo: batch.isDemo ?? false,
  };
}
