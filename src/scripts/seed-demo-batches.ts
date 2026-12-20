import "dotenv/config";
import { ObjectId, type Document } from "mongodb";
import mongoose from "mongoose";
import { setServers } from "node:dns";
import { auth } from "../auth.js";
import { authDatabase, authMongoClient } from "../config/auth-database.js";
import { connectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { BatchModel, type HarvestBatch } from "../modules/batches/batch.model.js";
import { CropModel } from "../modules/crops/crop.model.js";
import { OrderModel, type OrderStatus } from "../modules/orders/order.model.js";
import { PaymentModel } from "../modules/payments/payment.model.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo marketplace data cannot be seeded when NODE_ENV is production.");
}

if (process.env.DEMO_SEED_CONFIRM !== "YES") {
  throw new Error(
    "Set DEMO_SEED_CONFIRM=YES to confirm demo data will be written to your local MongoDB database.",
  );
}

const mongoHost = new URL(env.mongoUri).hostname.replace(/^\[|\]$/g, "").toLowerCase();
if (!["localhost", "127.0.0.1", "::1"].includes(mongoHost)) {
  throw new Error("Demo marketplace seeding is restricted to a local MongoDB database.");
}

const demoPassword = "KrishiDemo2026!";

type DemoUserInput = {
  name: string;
  email: string;
  phone: string;
  district: string;
  role: "user" | "operator";
  farmName?: string;
};

type DemoUserRecord = Document & {
  _id?: ObjectId | string;
  id?: string;
  email?: string;
  role?: string;
};

type SeededUser = DemoUserInput & {
  id: string;
};

const demoBuyer: DemoUserInput = {
  name: "KrishiHaat Demo Buyer",
  email: "demo.buyer@example.com",
  phone: "+8801700000101",
  district: "Dhaka",
  role: "user",
};

const demoOperators: DemoUserInput[] = [
  {
    name: "KrishiHaat Demo Operator",
    email: "demo.operator@example.com",
    phone: "+8801700000102",
    district: "Rajshahi",
    role: "operator",
    farmName: "Green Orchard Farm",
  },
  {
    name: "Nusrat Jahan",
    email: "demo.operator2@example.com",
    phone: "+8801700000103",
    district: "Bogura",
    role: "operator",
    farmName: "Shobuj Krishi Group",
  },
];

const demoCrops = [
  {
    name: "Mango",
    category: "Fruit",
    season: "Summer",
    description: "Sweet seasonal mangoes grown by local farmers.",
    imageUrl:
      "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Tomato",
    category: "Vegetable",
    season: "Winter",
    description: "Fresh winter tomatoes harvested from local farms.",
    imageUrl:
      "https://images.unsplash.com/photo-1546094096-0df4bcaaa337?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Pineapple",
    category: "Fruit",
    season: "Summer",
    description: "Juicy, locally grown pineapple harvested in season.",
    imageUrl:
      "https://images.unsplash.com/photo-1550258987-190a2d41a8ba?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Rice",
    category: "Rice & Grain",
    season: "Autumn",
    description: "Locally harvested rice, grown in Bangladesh's fertile fields.",
    imageUrl:
      "https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Potato",
    category: "Vegetable",
    season: "Winter",
    description: "Fresh potatoes harvested from local winter fields.",
    imageUrl:
      "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Banana",
    category: "Fruit",
    season: "Year-round",
    description: "Locally grown bananas available throughout the year.",
    imageUrl:
      "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Cauliflower",
    category: "Vegetable",
    season: "Winter",
    description: "Seasonal cauliflower freshly picked from local farms.",
    imageUrl:
      "https://images.unsplash.com/photo-1568584711075-3d021a7c3ca3?auto=format&fit=crop&w=1200&q=85",
  },
  {
    name: "Lentil",
    category: "Rice & Grain",
    season: "Winter",
    description: "Nutritious lentils harvested by local growers.",
    imageUrl:
      "https://images.unsplash.com/photo-1515543904379-3d757afe72e4?auto=format&fit=crop&w=1200&q=85",
  },
];

type DemoHarvest = {
  title: string;
  cropName: string;
  category: string;
  description: string;
  imageUrl: string;
  district: string;
  harvestInDays: number;
  pricePerKg: number;
  availableKg: number;
  totalKg: number;
  minimumOrderKg: number;
  deliveryCharge: number;
  operatorIndex: 0 | 1;
  status: HarvestBatch["status"];
};

const demoHarvests: DemoHarvest[] = [
  {
    title: "Sweet seasonal mango harvest",
    cropName: "Mango",
    category: "Fruit",
    description:
      "A fragrant seasonal mango harvest, carefully grown and picked at peak ripeness. Reserve your share directly from the farm.",
    imageUrl: demoCrops[0].imageUrl,
    district: "Rajshahi",
    harvestInDays: 150,
    pricePerKg: 180,
    availableKg: 70,
    totalKg: 100,
    minimumOrderKg: 2,
    deliveryCharge: 80,
    operatorIndex: 0,
    status: "open",
  },
  {
    title: "Fresh organic tomatoes",
    cropName: "Tomato",
    category: "Vegetable",
    description:
      "Bright, flavourful tomatoes grown with care in fertile soil. Harvested to order and packed fresh from the field.",
    imageUrl: demoCrops[1].imageUrl,
    district: "Bogura",
    harvestInDays: 45,
    pricePerKg: 65,
    availableKg: 0,
    totalKg: 60,
    minimumOrderKg: 1,
    deliveryCharge: 60,
    operatorIndex: 1,
    status: "open",
  },
  {
    title: "Naturally sweet pineapple",
    cropName: "Pineapple",
    category: "Fruit",
    description:
      "A small-batch pineapple harvest from the hill gardens, grown for a naturally sweet taste and juicy texture.",
    imageUrl: demoCrops[2].imageUrl,
    district: "Rangamati",
    harvestInDays: 120,
    pricePerKg: 95,
    availableKg: 0,
    totalKg: 120,
    minimumOrderKg: 2,
    deliveryCharge: 100,
    operatorIndex: 0,
    status: "delivered",
  },
  {
    title: "Premium aromatic rice harvest",
    cropName: "Rice",
    category: "Rice & Grain",
    description:
      "A carefully dried rice harvest from local fields, prepared for a fresh and fragrant family meal.",
    imageUrl: demoCrops[3].imageUrl,
    district: "Dinajpur",
    harvestInDays: 70,
    pricePerKg: 78,
    availableKg: 60,
    totalKg: 120,
    minimumOrderKg: 5,
    deliveryCharge: 90,
    operatorIndex: 1,
    status: "dispatched",
  },
  {
    title: "Fresh potato field harvest",
    cropName: "Potato",
    category: "Vegetable",
    description: "Firm, freshly lifted potatoes sorted and packed by a local grower.",
    imageUrl: demoCrops[4].imageUrl,
    district: "Munshiganj",
    harvestInDays: 35,
    pricePerKg: 42,
    availableKg: 240,
    totalKg: 240,
    minimumOrderKg: 3,
    deliveryCharge: 70,
    operatorIndex: 0,
    status: "open",
  },
  {
    title: "Golden green banana harvest",
    cropName: "Banana",
    category: "Fruit",
    description: "A fresh local banana harvest, picked in small bunches from the farm.",
    imageUrl: demoCrops[5].imageUrl,
    district: "Narsingdi",
    harvestInDays: 55,
    pricePerKg: 55,
    availableKg: 90,
    totalKg: 90,
    minimumOrderKg: 2,
    deliveryCharge: 65,
    operatorIndex: 1,
    status: "open",
  },
  {
    title: "Winter cauliflower field harvest",
    cropName: "Cauliflower",
    category: "Vegetable",
    description: "Crisp, winter-grown cauliflower harvested fresh for local kitchens.",
    imageUrl: demoCrops[6].imageUrl,
    district: "Jessore",
    harvestInDays: 40,
    pricePerKg: 48,
    availableKg: 90,
    totalKg: 90,
    minimumOrderKg: 2,
    deliveryCharge: 60,
    operatorIndex: 0,
    status: "open",
  },
  {
    title: "Harvest-ready red lentils",
    cropName: "Lentil",
    category: "Rice & Grain",
    description: "A locally grown lentil crop, carefully dried and ready for the coming harvest.",
    imageUrl: demoCrops[7].imageUrl,
    district: "Rajshahi",
    harvestInDays: 85,
    pricePerKg: 115,
    availableKg: 110,
    totalKg: 110,
    minimumOrderKg: 2,
    deliveryCharge: 70,
    operatorIndex: 1,
    status: "open",
  },
  {
    title: "Seasonal sweet pumpkin",
    cropName: "Pumpkin",
    category: "Vegetable",
    description: "A small seasonal pumpkin batch grown on a family farm in Rangpur.",
    imageUrl:
      "https://images.unsplash.com/photo-1570586437263-ab629fccc818?auto=format&fit=crop&w=1200&q=85",
    district: "Rangpur",
    harvestInDays: 65,
    pricePerKg: 38,
    availableKg: 130,
    totalKg: 130,
    minimumOrderKg: 2,
    deliveryCharge: 65,
    operatorIndex: 0,
    status: "open",
  },
  {
    title: "Fresh cucumber harvest",
    cropName: "Cucumber",
    category: "Vegetable",
    description: "Freshly picked cucumbers grown with care by a local farming group.",
    imageUrl:
      "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?auto=format&fit=crop&w=1200&q=85",
    district: "Gazipur",
    harvestInDays: 30,
    pricePerKg: 52,
    availableKg: 80,
    totalKg: 80,
    minimumOrderKg: 1,
    deliveryCharge: 55,
    operatorIndex: 1,
    status: "open",
  },
];

type DemoPaidOrder = {
  tranId: string;
  batchTitle: string;
  quantityKg: number;
  status: Extract<OrderStatus, "confirmed" | "dispatched" | "delivered">;
};

const demoPaidOrders: DemoPaidOrder[] = [
  {
    tranId: "DEMO-SEED-ORDER-001",
    batchTitle: "Sweet seasonal mango harvest",
    quantityKg: 30,
    status: "confirmed",
  },
  {
    tranId: "DEMO-SEED-ORDER-002",
    batchTitle: "Fresh organic tomatoes",
    quantityKg: 30,
    status: "confirmed",
  },
  {
    tranId: "DEMO-SEED-ORDER-003",
    batchTitle: "Fresh organic tomatoes",
    quantityKg: 30,
    status: "confirmed",
  },
  {
    tranId: "DEMO-SEED-ORDER-004",
    batchTitle: "Naturally sweet pineapple",
    quantityKg: 60,
    status: "delivered",
  },
  {
    tranId: "DEMO-SEED-ORDER-005",
    batchTitle: "Naturally sweet pineapple",
    quantityKg: 60,
    status: "delivered",
  },
  {
    tranId: "DEMO-SEED-ORDER-006",
    batchTitle: "Premium aromatic rice harvest",
    quantityKg: 60,
    status: "dispatched",
  },
];

function daysFromNow(days: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

async function ensureDemoUser(input: DemoUserInput): Promise<SeededUser> {
  const users = authDatabase.collection<DemoUserRecord>("user");
  let user = await users.findOne({ email: input.email });

  if (user?.role && user.role !== input.role) {
    throw new Error(`Demo account ${input.email} already exists with a different role.`);
  }

  if (!user) {
    await auth.api.signUpEmail({
      body: {
        name: input.name,
        email: input.email,
        password: demoPassword,
        phone: input.phone,
        district: input.district,
        role: input.role,
        ...(input.farmName ? { farmName: input.farmName } : {}),
      },
    });
    user = await users.findOne({ email: input.email });
  }

  if (!user) {
    throw new Error(`Could not create demo account ${input.email}.`);
  }

  const id = user.id ?? user._id?.toString();
  if (!id) {
    throw new Error(`Demo account ${input.email} has no user ID.`);
  }

  await users.updateOne(
    { email: input.email },
    {
      $set: {
        name: input.name,
        phone: input.phone,
        district: input.district,
        role: input.role,
        isVerified: input.role === "operator",
        ...(input.farmName ? { farmName: input.farmName } : {}),
        updatedAt: new Date(),
      },
    },
  );

  return { ...input, id };
}

async function seedDemoMarketplace(): Promise<void> {
  if (env.mongoDnsServers.length > 0) {
    setServers(env.mongoDnsServers);
  }

  await connectDatabase();

  const buyer = await ensureDemoUser(demoBuyer);
  const operators = await Promise.all(demoOperators.map(ensureDemoUser));

  for (const crop of demoCrops) {
    const nameKey = crop.name.toLowerCase();
    await CropModel.updateOne(
      { nameKey },
      {
        $set: { category: crop.category, description: crop.description },
        $setOnInsert: {
          ...crop,
          nameKey,
          status: "active",
        },
      },
      { upsert: true, runValidators: true },
    ).exec();
  }

  const seededBatches = new Map<
    string,
    {
      id: string;
      title: string;
      cropName: string;
      imageUrl: string;
      farmName: string;
      operatorEmail: string;
      harvestDate: Date;
      pricePerKg: number;
      deliveryCharge: number;
    }
  >();

  for (const batch of demoHarvests) {
    const operator = operators[batch.operatorIndex];
    const crop = await CropModel.findOne({
      name: batch.cropName,
      status: "active",
    })
      .select("_id")
      .lean()
      .exec();
    if (!crop) {
      throw new Error(`Could not load active crop "${batch.cropName}" for demo batch.`);
    }
    const harvestDate = daysFromNow(batch.harvestInDays);
    const batchData = {
      title: batch.title,
      cropId: crop._id,
      cropName: batch.cropName,
      category: batch.category,
      description: batch.description,
      imageUrl: batch.imageUrl,
      district: batch.district,
      harvestDate,
      pricePerKg: batch.pricePerKg,
      availableKg: batch.availableKg,
      totalKg: batch.totalKg,
      minimumOrderKg: batch.minimumOrderKg,
      deliveryCharge: batch.deliveryCharge,
      farmName: operator.farmName ?? operator.name,
      operatorId: operator.id,
      operatorName: operator.name,
      operatorEmail: operator.email,
      status: batch.status,
      isDemo: true,
    } satisfies Partial<HarvestBatch>;

    await BatchModel.updateOne(
      { title: batch.title, isDemo: true },
      { $set: batchData },
      { upsert: true, runValidators: true },
    ).exec();

    const savedBatch = await BatchModel.findOne({
      title: batch.title,
      isDemo: true,
    })
      .lean()
      .exec();
    if (!savedBatch) {
      throw new Error(`Could not load seeded batch "${batch.title}".`);
    }

    seededBatches.set(batch.title, {
      id: savedBatch._id.toString(),
      title: savedBatch.title,
      cropName: savedBatch.cropName,
      imageUrl: savedBatch.imageUrl,
      farmName: savedBatch.farmName,
      operatorEmail: savedBatch.operatorEmail ?? operator.email,
      harvestDate: savedBatch.harvestDate,
      pricePerKg: savedBatch.pricePerKg,
      deliveryCharge: savedBatch.deliveryCharge ?? 0,
    });
  }

  for (const demoOrder of demoPaidOrders) {
    const batch = seededBatches.get(demoOrder.batchTitle);
    if (!batch) {
      throw new Error(`Could not find batch for demo order ${demoOrder.tranId}.`);
    }

    const subtotalAmount = demoOrder.quantityKg * batch.pricePerKg;
    const totalAmount = subtotalAmount + batch.deliveryCharge;
    await OrderModel.updateOne(
      { tranId: demoOrder.tranId },
      {
        $set: {
          batchId: new mongoose.Types.ObjectId(batch.id),
          batchTitle: batch.title,
          cropName: batch.cropName,
          batchImageUrl: batch.imageUrl,
          farmName: batch.farmName,
          operatorEmail: batch.operatorEmail,
          harvestDate: batch.harvestDate,
          buyerId: buyer.id,
          buyerName: buyer.name,
          buyerEmail: buyer.email,
          phone: buyer.phone,
          deliveryDistrict: "Dhaka",
          deliveryAddress: "Demo delivery address",
          quantityKg: demoOrder.quantityKg,
          pricePerKg: batch.pricePerKg,
          subtotalAmount,
          deliveryCharge: batch.deliveryCharge,
          totalAmount,
          status: demoOrder.status,
          paymentStatus: "paid",
        },
      },
      { upsert: true, runValidators: true },
    ).exec();

    const savedOrder = await OrderModel.findOne({ tranId: demoOrder.tranId })
      .lean()
      .exec();
    if (!savedOrder) {
      throw new Error(`Could not load seeded order ${demoOrder.tranId}.`);
    }

    await PaymentModel.updateOne(
      { tranId: demoOrder.tranId },
      {
        $set: {
          orderId: savedOrder._id,
          buyerId: buyer.id,
          buyerEmail: buyer.email,
          operatorEmail: batch.operatorEmail,
          batchId: new mongoose.Types.ObjectId(batch.id),
          batchTitle: batch.title,
          cropName: batch.cropName,
          amount: totalAmount,
          currency: "BDT",
          tranId: demoOrder.tranId,
          method: "SSLCommerz",
          status: "VALID",
        },
      },
      { upsert: true, runValidators: true },
    ).exec();
  }

  console.log(
    `Seeded ${demoCrops.length} demo crops, ${operators.length} verified operators, ${demoHarvests.length} demo batches, and ${demoPaidOrders.length} synthetic paid orders in the local database.`,
  );
}

void seedDemoMarketplace()
  .catch((error: unknown) => {
    console.error("Failed to seed demo marketplace data:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([mongoose.disconnect(), authMongoClient.close()]);
  });
