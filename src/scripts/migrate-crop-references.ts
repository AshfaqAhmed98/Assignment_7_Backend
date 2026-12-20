import "dotenv/config";
import mongoose from "mongoose";
import { ObjectId, type Document } from "mongodb";
import { authMongoClient } from "../config/auth-database.js";
import { connectDatabase } from "../config/database.js";
import { BatchModel } from "../modules/batches/batch.model.js";
import { CropModel, cropCategories } from "../modules/crops/crop.model.js";
import { OrderModel } from "../modules/orders/order.model.js";
import { PaymentModel } from "../modules/payments/payment.model.js";

type RawCrop = Document & {
  _id: ObjectId;
  name: string;
  nameKey: string;
  category: string;
  description?: string;
};

type RawBatch = Document & {
  _id: ObjectId;
  cropId?: ObjectId | string;
  cropName: string;
  category?: string;
};

type RawOrder = Document & {
  _id: ObjectId;
  batchId: ObjectId | string;
};

type RawPayment = Document & {
  _id: ObjectId;
  orderId: ObjectId | string;
  batchId: ObjectId | string;
};

const cropDescriptions: Readonly<Record<string, string>> = {
  banana: "Locally grown bananas, available through the year.",
  "chinigura rice": "Aromatic Chinigura rice harvested from local fields.",
  "himsagar mango": "Sweet, aromatic mangoes grown in the Rajshahi region.",
  lychee: "Fresh seasonal lychee with a naturally sweet taste.",
  pineapple: "Juicy pineapple harvested from Bangladesh's hill gardens.",
  potato: "Freshly harvested potatoes from Bangladesh's winter fields.",
  "sundarbans honey": "Seasonal honey gathered from the Sundarbans region.",
  tomato: "Ripe winter tomatoes grown by local farm operators.",
};
const cropNameAliases: Readonly<Record<string, string>> = {
  mango: "himsagar mango",
  rice: "chinigura rice",
};

function getObjectId(value: unknown, label: string): ObjectId {
  if (value instanceof ObjectId) return value;
  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }
  throw new Error(`${label} is not a valid ObjectId.`);
}

async function migrateCropReferences() {
  await connectDatabase();

  const db = mongoose.connection.db;
  if (!db) throw new Error("Connected MongoDB database is unavailable.");
  const databaseName = db.databaseName;
  const expectedDatabase = process.env.CROP_REFERENCE_MIGRATION_EXPECTED_DB;
  const apply = process.env.CROP_REFERENCE_MIGRATION_APPLY === "YES";
  if (apply && (!expectedDatabase || expectedDatabase !== databaseName)) {
    throw new Error(
      "Refusing to apply migration: set CROP_REFERENCE_MIGRATION_EXPECTED_DB to the exact database name shown by the dry run.",
    );
  }

  const cropCollection = db.collection<RawCrop>(CropModel.collection.name);
  const batchCollection = db.collection<RawBatch>(BatchModel.collection.name);
  const orderCollection = db.collection<RawOrder>(OrderModel.collection.name);
  const paymentCollection = db.collection<RawPayment>(PaymentModel.collection.name);
  const [crops, batches, orders, payments] = await Promise.all([
    cropCollection.find({}).toArray(),
    batchCollection.find({}).toArray(),
    orderCollection.find({}).toArray(),
    paymentCollection.find({}).toArray(),
  ]);
  const cropsById = new Map(crops.map((crop) => [crop._id.toString(), crop]));
  const cropsByName = new Map(crops.map((crop) => [crop.nameKey, crop]));
  for (const [alias, nameKey] of Object.entries(cropNameAliases)) {
    const crop = cropsByName.get(nameKey);
    if (crop) cropsByName.set(alias, crop);
  }
  const batchIds = new Set(batches.map((batch) => batch._id.toString()));
  const orderIds = new Set(orders.map((order) => order._id.toString()));
  const issues: string[] = [];

  const cropUpdates = crops.flatMap((crop) => {
    const category = ["Grain", "Pulse"].includes(crop.category)
      ? "Rice & Grain"
      : crop.category;
    if (!cropCategories.some((allowedCategory) => allowedCategory === category)) {
      issues.push(`Crop "${crop.name}" has unsupported category "${crop.category}".`);
      return [];
    }
    const description =
      crop.description?.trim() ||
      cropDescriptions[crop.nameKey] ||
      cropDescriptions[crop.name.trim().toLocaleLowerCase()];
    if (!description) {
      issues.push(`Crop "${crop.name}" needs an approved description.`);
      return [];
    }
    const changes: Record<string, string> = {};
    if (crop.category !== category) changes.category = category;
    if (crop.description !== description) changes.description = description;
    return Object.keys(changes).length > 0
      ? [
          {
            updateOne: {
              filter: { _id: crop._id },
              update: { $set: changes },
            },
          },
        ]
      : [];
  });

  const batchUpdates = batches.flatMap((batch) => {
    const crop =
      (batch.cropId && cropsById.get(batch.cropId.toString())) ||
      cropsByName.get(batch.cropName.trim().toLocaleLowerCase());
    if (!crop) {
      issues.push(`Could not match batch "${batch.cropName}" to an existing crop.`);
      return [];
    }
    const changes: Record<string, unknown> = {};
    if (batch.cropId?.toString() !== crop._id.toString()) changes.cropId = crop._id;
    if (batch.cropName !== crop.name) changes.cropName = crop.name;
    const cropCategory = ["Grain", "Pulse"].includes(crop.category)
      ? "Rice & Grain"
      : crop.category;
    if (batch.category !== cropCategory) changes.category = cropCategory;
    return Object.keys(changes).length > 0
      ? [
          {
            updateOne: {
              filter: { _id: batch._id },
              update: { $set: changes },
            },
          },
        ]
      : [];
  });

  const orderUpdates = orders.flatMap((order) => {
    let batchId: ObjectId;
    try {
      batchId = getObjectId(order.batchId, `Order ${order._id} batchId`);
    } catch (error) {
      issues.push(error instanceof Error ? error.message : String(error));
      return [];
    }
    if (!batchIds.has(batchId.toString())) {
      issues.push(`Order ${order._id} refers to a missing batch.`);
      return [];
    }
    return typeof order.batchId === "string"
      ? [
          {
            updateOne: {
              filter: { _id: order._id },
              update: { $set: { batchId } },
            },
          },
        ]
      : [];
  });

  const paymentUpdates = payments.flatMap((payment) => {
    let orderId: ObjectId;
    let batchId: ObjectId;
    try {
      orderId = getObjectId(payment.orderId, `Payment ${payment._id} orderId`);
      batchId = getObjectId(payment.batchId, `Payment ${payment._id} batchId`);
    } catch (error) {
      issues.push(error instanceof Error ? error.message : String(error));
      return [];
    }
    if (!orderIds.has(orderId.toString())) {
      issues.push(`Payment ${payment._id} refers to a missing order.`);
      return [];
    }
    if (!batchIds.has(batchId.toString())) {
      issues.push(`Payment ${payment._id} refers to a missing batch.`);
      return [];
    }
    const changes: Record<string, ObjectId> = {};
    if (typeof payment.orderId === "string") changes.orderId = orderId;
    if (typeof payment.batchId === "string") changes.batchId = batchId;
    return Object.keys(changes).length > 0
      ? [
          {
            updateOne: {
              filter: { _id: payment._id },
              update: { $set: changes },
            },
          },
        ]
      : [];
  });

  console.log(
    JSON.stringify(
      {
        mode: apply ? "apply" : "dry-run",
        databaseName,
        counts: {
          crops: crops.length,
          batches: batches.length,
          orders: orders.length,
          payments: payments.length,
        },
        plannedUpdates: {
          crops: cropUpdates.length,
          batches: batchUpdates.length,
          orders: orderUpdates.length,
          payments: paymentUpdates.length,
        },
        blockingIssues: issues,
      },
      null,
      2,
    ),
  );
  if (issues.length > 0) {
    throw new Error("Resolve the reported data issues before applying the migration.");
  }
  if (!apply) {
    console.log("Dry run only. Set CROP_REFERENCE_MIGRATION_APPLY=YES and the expected database name to apply.");
    return;
  }

  await Promise.all([
    cropUpdates.length > 0 ? cropCollection.bulkWrite(cropUpdates) : Promise.resolve(),
    batchUpdates.length > 0 ? batchCollection.bulkWrite(batchUpdates) : Promise.resolve(),
    orderUpdates.length > 0 ? orderCollection.bulkWrite(orderUpdates) : Promise.resolve(),
    paymentUpdates.length > 0 ? paymentCollection.bulkWrite(paymentUpdates) : Promise.resolve(),
  ]);
  console.log("Crop descriptions and ObjectId references have been migrated.");
}

void migrateCropReferences()
  .catch((error: unknown) => {
    console.error("Failed to migrate crop references:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([mongoose.disconnect(), authMongoClient.close()]);
  });
