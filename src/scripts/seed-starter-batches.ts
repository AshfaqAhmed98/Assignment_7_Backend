import "dotenv/config";
import type { Document } from "mongodb";
import mongoose from "mongoose";
import { authDatabase, authMongoClient } from "../config/auth-database.js";
import { connectDatabase } from "../config/database.js";
import { BatchModel } from "../modules/batches/batch.model.js";
import { CropModel } from "../modules/crops/crop.model.js";

if (process.env.STARTER_BATCHES_CONFIRM !== "YES") {
  throw new Error(
    "Set STARTER_BATCHES_CONFIRM=YES to confirm that starter harvest batches will be added.",
  );
}

const requestedOperatorEmail = process.env.STARTER_BATCH_OPERATOR_EMAIL
  ?.trim()
  .toLocaleLowerCase();

const starterBatchDetails = [
  {
    cropName: "Himsagar Mango",
    title: "Rajshahi Himsagar mango harvest",
    district: "Rajshahi",
    harvestInDays: 150,
    pricePerKg: 180,
    totalKg: 180,
    minimumOrderKg: 2,
    deliveryCharge: 80,
    description:
      "A fragrant seasonal Himsagar mango harvest from Rajshahi. Reserve your quantity ahead of harvest; orders are packed for delivery after picking.",
  },
  {
    cropName: "Lychee",
    title: "Fresh Dinajpur lychee harvest",
    district: "Dinajpur",
    harvestInDays: 145,
    pricePerKg: 220,
    totalKg: 120,
    minimumOrderKg: 2,
    deliveryCharge: 80,
    description:
      "A seasonal lychee harvest from Dinajpur, offered by the kilogram for advance reservation and delivery after harvest.",
  },
  {
    cropName: "Potato",
    title: "Munshiganj potato harvest",
    district: "Munshiganj",
    harvestInDays: 50,
    pricePerKg: 42,
    totalKg: 260,
    minimumOrderKg: 5,
    deliveryCharge: 70,
    description:
      "A winter potato harvest from Munshiganj. Reserve the quantity you need before the harvest is packed for delivery.",
  },
  {
    cropName: "Chinigura Rice",
    title: "Aromatic Chinigura rice from Dinajpur",
    district: "Dinajpur",
    harvestInDays: 30,
    pricePerKg: 95,
    totalKg: 150,
    minimumOrderKg: 5,
    deliveryCharge: 90,
    description:
      "A fragrant Chinigura rice harvest from Dinajpur, available for advance order by the kilogram.",
  },
  {
    cropName: "Sundarbans Honey",
    title: "Sundarbans honey harvest from Khulna",
    district: "Khulna",
    harvestInDays: 140,
    pricePerKg: 650,
    totalKg: 45,
    minimumOrderKg: 1,
    deliveryCharge: 75,
    description:
      "A seasonal honey harvest from the Khulna region. Reserve a quantity ahead of the upcoming harvest.",
  },
  {
    cropName: "Banana",
    title: "Narsingdi banana harvest",
    district: "Narsingdi",
    harvestInDays: 35,
    pricePerKg: 55,
    totalKg: 200,
    minimumOrderKg: 3,
    deliveryCharge: 65,
    description:
      "Fresh bananas grown in Narsingdi, available for advance order by the kilogram.",
  },
  {
    cropName: "Pineapple",
    title: "Rangamati pineapple harvest",
    district: "Rangamati",
    harvestInDays: 200,
    pricePerKg: 95,
    totalKg: 140,
    minimumOrderKg: 2,
    deliveryCharge: 100,
    description:
      "A seasonal pineapple harvest from Rangamati. Place an advance order for delivery after the fruit is picked.",
  },
];

type DemoOperator = Document & {
  id?: string;
  email?: string;
  name?: string;
  farmName?: string;
  district?: string;
  role?: string;
  isVerified?: boolean;
};

async function seedStarterBatches() {
  await connectDatabase();

  if (!requestedOperatorEmail) {
    throw new Error(
      "Set STARTER_BATCH_OPERATOR_EMAIL to a verified operator account before adding harvest batches.",
    );
  }

  const users = authDatabase.collection<DemoOperator>("user");
  const operator = await users.findOne({
    email: requestedOperatorEmail,
    role: "operator",
    isVerified: true,
  });
  if (!operator) {
    throw new Error(
      "The specified account is not a verified operator. Verify the account in the Admin dashboard before adding harvest batches.",
    );
  }
  const operatorEmail = operator.email;
  const operatorId = operator.id ?? operator._id?.toString();
  const operatorName = operator.name?.trim() || operator.farmName?.trim();
  const farmName = operator.farmName?.trim();
  const missingFields = [
    !operatorEmail && "email",
    !operatorId && "account ID",
    !operatorName && "name",
    !farmName && "farm name",
  ].filter((field): field is string => Boolean(field));
  if (missingFields.length > 0) {
    throw new Error(
      `The verified operator profile is missing required fields: ${missingFields.join(", ")}.`,
    );
  }

  const cropNames = starterBatchDetails.map((batch) => batch.cropName);
  const crops = await CropModel.find({
    name: { $in: cropNames },
    status: "active",
  })
    .select("name category imageUrl")
    .lean()
    .exec();
  const cropsByName = new Map(crops.map((crop) => [crop.name, crop]));
  const missingCrops = cropNames.filter((name) => !cropsByName.has(name));
  if (missingCrops.length > 0) {
    throw new Error(
      `Add these crops as active before seeding batches: ${missingCrops.join(", ")}.`,
    );
  }

  let added = 0;
  for (const batch of starterBatchDetails) {
    const crop = cropsByName.get(batch.cropName);
    if (!crop) {
      throw new Error(`Active crop "${batch.cropName}" could not be loaded.`);
    }

    const result = await BatchModel.updateOne(
      { title: batch.title, operatorEmail },
      {
        $set: { cropId: crop._id, cropName: crop.name, category: crop.category },
        $setOnInsert: {
          title: batch.title,
          cropName: crop.name,
          category: crop.category,
          description: batch.description,
          imageUrl: crop.imageUrl,
          district: batch.district,
          harvestDate: new Date(Date.now() + batch.harvestInDays * 86_400_000),
          pricePerKg: batch.pricePerKg,
          availableKg: batch.totalKg,
          totalKg: batch.totalKg,
          minimumOrderKg: batch.minimumOrderKg,
          deliveryCharge: batch.deliveryCharge,
          farmName,
          operatorId,
          operatorName,
          operatorEmail,
          status: "open",
          isDemo: false,
        },
      },
      { upsert: true, runValidators: true },
    ).exec();
    if (result.upsertedCount > 0) added += 1;
  }

  console.log(
    `Added ${added} harvest batches; ${starterBatchDetails.length} starter batches are available.`,
  );
}

void seedStarterBatches()
  .catch((error: unknown) => {
    console.error("Failed to seed starter batches:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([mongoose.disconnect(), authMongoClient.close()]);
  });
