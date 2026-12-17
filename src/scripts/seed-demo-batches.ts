import "dotenv/config";
import mongoose from "mongoose";
import { setServers } from "node:dns";
import { authMongoClient } from "../config/auth-database.js";
import { connectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { BatchModel, type HarvestBatch } from "../modules/batches/batch.model.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo batches cannot be seeded when NODE_ENV is production.");
}

if (process.env.DEMO_SEED_CONFIRM !== "YES") {
  throw new Error(
    "Set DEMO_SEED_CONFIRM=YES to confirm demo batches will be written to the configured MongoDB database.",
  );
}

const demoHarvests: Array<Pick<
  HarvestBatch,
  | "title"
  | "cropName"
  | "category"
  | "description"
  | "imageUrl"
  | "district"
  | "harvestDate"
  | "pricePerKg"
  | "availableKg"
  | "totalKg"
  | "minimumOrderKg"
  | "deliveryCharge"
  | "farmName"
  | "operatorName"
  | "status"
  | "isDemo"
>> = [
  {
    title: "Sweet seasonal mango harvest",
    cropName: "Mango",
    category: "Fruit",
    description:
      "A fragrant seasonal mango harvest, carefully grown and picked at peak ripeness. Reserve your share directly from the farm.",
    imageUrl:
      "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=1400&q=85",
    district: "Rajshahi",
    harvestDate: new Date("2027-06-18T00:00:00.000Z"),
    pricePerKg: 180,
    availableKg: 320,
    totalKg: 400,
    minimumOrderKg: 2,
    deliveryCharge: 80,
    farmName: "Green Orchard Farm",
    operatorName: "Rahim Uddin",
    status: "open",
    isDemo: true,
  },
  {
    title: "Fresh organic tomatoes",
    cropName: "Tomato",
    category: "Vegetable",
    description:
      "Bright, flavourful tomatoes grown with care in fertile soil. Harvested to order and packed fresh from the field.",
    imageUrl:
      "https://images.unsplash.com/photo-1546094096-0df4bcaaa337?auto=format&fit=crop&w=1400&q=85",
    district: "Bogura",
    harvestDate: new Date("2027-01-22T00:00:00.000Z"),
    pricePerKg: 65,
    availableKg: 145,
    totalKg: 200,
    minimumOrderKg: 1,
    deliveryCharge: 60,
    farmName: "Shobuj Krishi Group",
    operatorName: "Nusrat Jahan",
    status: "open",
    isDemo: true,
  },
  {
    title: "Naturally sweet pineapple",
    cropName: "Pineapple",
    category: "Fruit",
    description:
      "A small-batch pineapple harvest from the hill gardens, grown for a naturally sweet taste and juicy texture.",
    imageUrl:
      "https://images.unsplash.com/photo-1550258987-190a2d41a8ba?auto=format&fit=crop&w=1400&q=85",
    district: "Rangamati",
    harvestDate: new Date("2027-05-30T00:00:00.000Z"),
    pricePerKg: 95,
    availableKg: 0,
    totalKg: 120,
    minimumOrderKg: 2,
    deliveryCharge: 100,
    farmName: "Paharika Growers",
    operatorName: "Karim Chakma",
    status: "open",
    isDemo: true,
  },
];

async function seedDemoBatches(): Promise<void> {
  if (env.mongoDnsServers.length > 0) {
    setServers(env.mongoDnsServers);
  }

  await connectDatabase();

  for (const batch of demoHarvests) {
    await BatchModel.updateOne(
      { title: batch.title, isDemo: true },
      { $set: batch },
      { upsert: true, runValidators: true },
    ).exec();
  }

  console.log(`Seeded ${demoHarvests.length} demo harvest batches.`);
}

void seedDemoBatches()
  .catch((error: unknown) => {
    console.error("Failed to seed demo harvest batches:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([mongoose.disconnect(), authMongoClient.close()]);
  });
