import { BatchModel } from "./batch.model.js";

async function findOpenBatches(featuredOnly: boolean) {
  const query = featuredOnly
    ? { status: "open", availableKg: { $gt: 0 } }
    : { status: "open" };
  let request = BatchModel.find(query)
    .sort({ createdAt: -1 })
    .select(
      "_id title cropName imageUrl district harvestDate pricePerKg availableKg farmName",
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
  }));
}

export function getOpenBatches() {
  return findOpenBatches(false);
}

export function getFeaturedOpenBatches() {
  return findOpenBatches(true);
}
