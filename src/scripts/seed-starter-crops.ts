import "dotenv/config";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import { authMongoClient } from "../config/auth-database.js";
import { CropModel } from "../modules/crops/crop.model.js";

if (process.env.STARTER_CROPS_CONFIRM !== "YES") {
  throw new Error(
    "Set STARTER_CROPS_CONFIRM=YES to confirm that missing starter crops will be added.",
  );
}

const starterCrops = [
  {
    name: "Himsagar Mango",
    category: "Fruit",
    season: "May to July",
    description: "Sweet, aromatic mangoes grown in the Rajshahi region.",
    imageUrl:
      "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Lychee",
    category: "Fruit",
    season: "May to June",
    description: "Fresh seasonal lychee with a naturally sweet taste.",
    imageUrl:
      "https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Pineapple",
    category: "Fruit",
    season: "June to September",
    description: "Juicy pineapple harvested from Bangladesh's hill gardens.",
    imageUrl:
      "https://images.unsplash.com/photo-1550258987-190a2d41a8ba?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Banana",
    category: "Fruit",
    season: "Year-round",
    description: "Locally grown bananas, available through the year.",
    imageUrl:
      "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Tomato",
    category: "Vegetable",
    season: "November to March",
    description: "Ripe winter tomatoes grown by local farm operators.",
    imageUrl:
      "https://images.unsplash.com/photo-1546094096-0df4bcaaa337?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Potato",
    category: "Vegetable",
    season: "December to March",
    description: "Freshly harvested potatoes from Bangladesh's winter fields.",
    imageUrl:
      "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Chinigura Rice",
    category: "Rice & Grain",
    season: "November to January",
    description: "Aromatic Chinigura rice harvested from local fields.",
    imageUrl:
      "https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Sundarbans Honey",
    category: "Honey & Dairy",
    season: "April to June",
    description: "Seasonal honey gathered from the Sundarbans region.",
    imageUrl:
      "https://images.unsplash.com/photo-1587049352851-8d4e89133924?auto=format&fit=crop&w=1200&q=85",
  },
];

async function seedStarterCrops() {
  await connectDatabase();

  let added = 0;
  for (const crop of starterCrops) {
    const result = await CropModel.updateOne(
      { nameKey: crop.name.toLocaleLowerCase() },
      {
        $set: { category: crop.category, description: crop.description },
        $setOnInsert: {
          ...crop,
          nameKey: crop.name.toLocaleLowerCase(),
          status: "active",
        },
      },
      { upsert: true, runValidators: true },
    ).exec();
    if (result.upsertedCount > 0) added += 1;
  }

  const activeStarterCrops = await CropModel.countDocuments({
    nameKey: { $in: starterCrops.map((crop) => crop.name.toLocaleLowerCase()) },
    status: "active",
  }).exec();

  console.log(
    `Added ${added} missing starter crops; ${activeStarterCrops} of ${starterCrops.length} starter crops are active.`,
  );
  if (activeStarterCrops !== starterCrops.length) {
    console.warn(
      "Some starter crops already existed but are inactive; they were left unchanged.",
    );
  }
}

void seedStarterCrops()
  .catch((error: unknown) => {
    console.error("Failed to seed starter crops:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([mongoose.disconnect(), authMongoClient.close()]);
  });
