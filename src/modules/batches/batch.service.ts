import { BatchModel } from "./batch.model.js";

export async function getLatestOpenBatches() {
  const batches = await BatchModel.find({
    status: "open",
    availableKg: { $gt: 0 },
  })
    .sort({ createdAt: -1 })
    .limit(6)
    .select(
      "_id title cropName imageUrl district harvestDate pricePerKg availableKg farmName",
    )
    .lean()
    .exec();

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
  }));
}
