import { ObjectId, type Document } from "mongodb";
import mongoose from "mongoose";
import { authDatabase } from "../../config/auth-database.js";
import { BatchModel } from "../batches/batch.model.js";
import { CropModel, type CropStatus } from "../crops/crop.model.js";
import { OrderModel } from "../orders/order.model.js";
import { PaymentModel, type PaymentRecordStatus } from "../payments/payment.model.js";

type UserRecord = Document & {
  _id?: ObjectId | string;
  id?: string;
  name?: string;
  image?: string | null;
  email?: string;
  role?: string;
  district?: string;
  isVerified?: boolean;
  createdAt?: Date | string;
};

export type CropInput = {
  imageUrl: string;
  name: string;
  category: string;
  season: string;
  status: CropStatus;
};

function formatCrop(crop: {
  _id: mongoose.Types.ObjectId;
  imageUrl: string;
  name: string;
  category: string;
  season: string;
  status: CropStatus;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: crop._id.toString(),
    imageUrl: crop.imageUrl,
    name: crop.name,
    category: crop.category,
    season: crop.season,
    status: crop.status,
    createdAt: crop.createdAt.toISOString(),
    updatedAt: crop.updatedAt.toISOString(),
  };
}

function formatUser(user: UserRecord) {
  const joinedAt =
    user.createdAt instanceof Date
      ? user.createdAt.toISOString()
      : typeof user.createdAt === "string" && Number.isFinite(Date.parse(user.createdAt))
        ? new Date(user.createdAt).toISOString()
        : null;
  return {
    id: user.id ?? user._id?.toString() ?? "",
    name: user.name ?? "",
    image: user.image ?? null,
    email: user.email ?? "",
    role: user.role ?? "user",
    district: user.district ?? "",
    joinedAt,
    isVerified: user.role === "operator" && user.isVerified === true,
  };
}

function getUserCollection() {
  return authDatabase.collection<UserRecord>("user");
}

export async function getAdminOverview() {
  const users = getUserCollection();
  const [totalUsers, totalOperators, operatorsAwaitingVerification, totalBatches, paymentStats] =
    await Promise.all([
      users.countDocuments({}),
      users.countDocuments({ role: "operator" }),
      users.countDocuments({ role: "operator", isVerified: { $ne: true } }),
      BatchModel.countDocuments({}).exec(),
      PaymentModel.aggregate<{
        revenue: Array<{ value: number }>;
        chart: Array<{ label: string; value: number }>;
      }>([
        { $match: { status: "VALID" } },
        {
          $facet: {
            revenue: [{ $group: { _id: null, value: { $sum: "$amount" } } }],
            chart: [
              {
                $lookup: {
                  from: BatchModel.collection.name,
                  let: { batchId: "$batchId" },
                  pipeline: [
                    {
                      $match: {
                        $expr: { $eq: [{ $toString: "$_id" }, "$$batchId"] },
                      },
                    },
                    { $project: { category: 1 } },
                  ],
                  as: "batch",
                },
              },
              { $unwind: { path: "$batch", preserveNullAndEmptyArrays: true } },
              {
                $group: {
                  _id: { $ifNull: ["$batch.category", "Produce"] },
                  value: { $sum: "$amount" },
                },
              },
              { $sort: { value: -1, _id: 1 } },
              { $project: { _id: 0, label: "$_id", value: 1 } },
            ],
          },
        },
      ]).exec(),
    ]);

  const stats = paymentStats[0];
  return {
    totalUsers,
    totalOperators,
    operatorsAwaitingVerification,
    totalBatches,
    totalRevenue: stats?.revenue[0]?.value ?? 0,
    chart: stats?.chart ?? [],
  };
}

export async function listCrops() {
  const crops = await CropModel.find({})
    .sort({ name: 1 })
    .lean()
    .exec();
  return crops.map((crop) => formatCrop(crop));
}

export async function createCrop(input: CropInput) {
  try {
    const crop = await CropModel.create({
      ...input,
      nameKey: input.name.toLocaleLowerCase(),
    });
    return { kind: "created" as const, crop: formatCrop(crop.toObject()) };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return { kind: "duplicate" as const };
    }
    throw error;
  }
}

export async function updateCrop(id: string, input: Partial<CropInput>) {
  const crop = await CropModel.findById(id).lean().exec();
  if (!crop) return { kind: "not_found" as const };

  const nameChanged = input.name !== undefined && input.name !== crop.name;

  try {
    const updated = await CropModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...input,
          ...(nameChanged ? { nameKey: input.name!.toLocaleLowerCase() } : {}),
        },
      },
      { new: true, runValidators: true },
    )
      .lean()
      .exec();
    if (!updated) return { kind: "not_found" as const };

    if (input.category !== undefined || input.name !== undefined) {
      await BatchModel.updateMany(
        { cropName: crop.name },
        {
          $set: {
            cropName: updated.name,
            category: updated.category,
          },
        },
      ).exec();
    }
    return { kind: "updated" as const, crop: formatCrop(updated) };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return { kind: "duplicate" as const };
    }
    throw error;
  }
}

export async function deleteCrop(id: string) {
  const crop = await CropModel.findById(id).lean().exec();
  if (!crop) return "not_found" as const;
  if (await BatchModel.exists({ cropName: crop.name }).exec()) {
    return "referenced" as const;
  }
  await CropModel.deleteOne({ _id: id }).exec();
  return "deleted" as const;
}

export async function getAdminUsers(role?: string) {
  const filter = role && role !== "all" ? { role } : {};
  const users = await getUserCollection()
    .find(filter)
    .sort({ createdAt: -1 })
    .project<UserRecord>({
      _id: 1,
      id: 1,
      name: 1,
      image: 1,
      email: 1,
      role: 1,
      district: 1,
      isVerified: 1,
      createdAt: 1,
    })
    .toArray();
  return users.map(formatUser);
}

function getUserIdFilter(id: string) {
  return {
    $or: [
      { _id: id },
      ...(ObjectId.isValid(id) ? [{ _id: new ObjectId(id) }] : []),
      { id },
    ],
  };
}

export async function setOperatorVerification(id: string, isVerified: boolean) {
  const collection = getUserCollection();
  const filter = { ...getUserIdFilter(id), role: "operator" };
  const result = await collection.updateOne(filter, { $set: { isVerified } });
  if (result.matchedCount === 0) return null;
  const user = await collection.findOne(filter, {
    projection: {
      _id: 1,
      id: 1,
      name: 1,
      image: 1,
      email: 1,
      role: 1,
      district: 1,
      isVerified: 1,
      createdAt: 1,
    },
  });
  return user ? formatUser(user) : null;
}

export async function getAdminBatches(status?: string) {
  const filter = status && status !== "all" ? { status } : {};
  const [batches, sales] = await Promise.all([
    BatchModel.find(filter)
      .sort({ createdAt: -1 })
      .lean()
      .exec(),
    PaymentModel.aggregate<{ _id: string; soldKg: number }>([
      { $match: { status: "VALID" } },
      {
        $lookup: {
          from: OrderModel.collection.name,
          localField: "tranId",
          foreignField: "tranId",
          as: "order",
        },
      },
      { $unwind: "$order" },
      {
        $group: {
          _id: "$batchId",
          soldKg: { $sum: "$order.quantityKg" },
        },
      },
    ]).exec(),
  ]);
  const soldByBatch = new Map(sales.map((sale) => [sale._id, sale.soldKg]));
  return batches.map((batch) => {
    const soldKg = soldByBatch.get(batch._id.toString()) ?? 0;
    const totalKg = batch.totalKg ?? batch.availableKg + soldKg;
    return {
      id: batch._id.toString(),
      title: batch.title,
      crop: {
        name: batch.cropName,
        category: batch.category ?? "Produce",
      },
      operator: {
        id: batch.operatorId ?? "",
        name: batch.operatorName ?? batch.farmName,
        farmName: batch.farmName,
      },
      harvestDate: batch.harvestDate.toISOString(),
      soldKg,
      totalKg,
      status: batch.status,
    };
  });
}

export async function getAdminTransactions(status?: PaymentRecordStatus) {
  const match = status ? { status } : {};
  const [transactions, revenue] = await Promise.all([
    PaymentModel.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: OrderModel.collection.name,
          localField: "tranId",
          foreignField: "tranId",
          as: "order",
        },
      },
      { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: BatchModel.collection.name,
          let: { batchId: "$batchId" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: [{ $toString: "$_id" }, "$$batchId"] },
              },
            },
            { $project: { operatorId: 1, operatorName: 1, farmName: 1, category: 1 } },
          ],
          as: "batch",
        },
      },
      { $unwind: { path: "$batch", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          tranId: 1,
          batchId: 1,
          batchTitle: 1,
          amount: 1,
          method: 1,
          status: 1,
          createdAt: 1,
          buyerId: "$buyerId",
          buyerName: "$order.buyerName",
          buyerEmail: "$order.buyerEmail",
          buyerDistrict: "$order.deliveryDistrict",
          quantityKg: "$order.quantityKg",
          operatorId: "$batch.operatorId",
          operatorName: { $ifNull: ["$batch.operatorName", "$batch.farmName"] },
          cropName: { $ifNull: ["$batch.category", "$cropName"] },
          cropLabel: "$cropName",
        },
      },
    ]).exec(),
    PaymentModel.aggregate<{ total: number }>([
      { $match: { status: "VALID" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]).exec(),
  ]);

  return {
    transactions: transactions.map((transaction) => ({
      id: transaction._id.toString(),
      tranId: transaction.tranId,
      batchId: transaction.batchId,
      batchTitle: transaction.batchTitle,
      amount: transaction.amount,
      method: transaction.method,
      status: transaction.status,
      createdAt: transaction.createdAt.toISOString(),
      buyer: {
        id: transaction.buyerId ?? "",
        name: transaction.buyerName ?? "",
        email: transaction.buyerEmail ?? "",
        district: transaction.buyerDistrict ?? "",
      },
      operator: {
        id: transaction.operatorId ?? "",
        name: transaction.operatorName ?? "",
      },
      crop: {
        name: transaction.cropLabel ?? "",
        category: transaction.cropName ?? "Produce",
      },
      quantityKg: transaction.quantityKg ?? null,
    })),
    totalValidRevenue: revenue[0]?.total ?? 0,
  };
}

export const paymentStatuses: PaymentRecordStatus[] = [
  "PENDING",
  "VALID",
  "FAILED",
  "CANCELLED",
  "REFUND_PENDING",
];
