import "dotenv/config";
import mongoose from "mongoose";
import { authMongoClient } from "../config/auth-database.js";
import { connectDatabase } from "../config/database.js";
import { BatchModel } from "../modules/batches/batch.model.js";
import { CropModel } from "../modules/crops/crop.model.js";

if (process.env.CROP_REFERENCE_MIGRATION_CONFIRM !== "YES") {
  throw new Error(
    "Set CROP_REFERENCE_MIGRATION_CONFIRM=YES to backfill crop references on existing batches.",
  );
}

async function migrateCropReferences() {
  await connectDatabase();

  await CropModel.updateMany(
    { category: { $in: ["Grain", "Pulse"] } },
    { $set: { category: "Rice & Grain" } },
  ).exec();

  const unlinkedBatches = await BatchModel.find({
    $or: [{ cropId: { $exists: false } }, { cropId: null }],
  })
    .select("_id cropName")
    .lean()
    .exec();
  if (unlinkedBatches.length === 0) {
    console.log("All harvest batches already have crop references.");
    return;
  }

  const cropKeys = [...new Set(unlinkedBatches.map((batch) => batch.cropName.toLocaleLowerCase()))];
  const crops = await CropModel.find({ nameKey: { $in: cropKeys } })
    .select("_id nameKey name category")
    .lean()
    .exec();
  const cropsByNameKey = new Map(crops.map((crop) => [crop.nameKey, crop]));
  const missingCropNames = [
    ...new Set(
      unlinkedBatches
        .filter((batch) => !cropsByNameKey.has(batch.cropName.toLocaleLowerCase()))
        .map((batch) => batch.cropName),
    ),
  ];
  if (missingCropNames.length > 0) {
    throw new Error(
      `Could not match existing batches to crop records: ${missingCropNames.join(", ")}.`,
    );
  }

  const results = await Promise.all(
    unlinkedBatches.map((batch) => {
      const crop = cropsByNameKey.get(batch.cropName.toLocaleLowerCase());
      if (!crop) {
        throw new Error(`Crop reference not found for batch "${batch.cropName}".`);
      }
      return BatchModel.updateOne(
        {
          _id: batch._id,
          $or: [{ cropId: { $exists: false } }, { cropId: null }],
        },
        {
          $set: {
            cropId: crop._id,
            cropName: crop.name,
            category: crop.category,
          },
        },
      ).exec();
    }),
  );
  const updated = results.reduce((total, result) => total + result.modifiedCount, 0);
  console.log(`Backfilled crop references for ${updated} of ${unlinkedBatches.length} batches.`);
}

void migrateCropReferences()
  .catch((error: unknown) => {
    console.error("Failed to migrate crop references:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([mongoose.disconnect(), authMongoClient.close()]);
  });
