import { ObjectId, type Document } from "mongodb";
import mongoose from "mongoose";
import { auth } from "../../auth.js";
import { authDatabase } from "../../config/auth-database.js";
import { BatchModel } from "../batches/batch.model.js";
import { OrderModel } from "../orders/order.model.js";
import { PaymentModel, type PaymentRecordStatus } from "../payments/payment.model.js";
import { getRecentMonthBuckets } from "./dashboard.service.js";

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
  const months = getRecentMonthBuckets(12);
  const firstMonth = months[0];
  const lastMonth = months[months.length - 1];
  if (!firstMonth || !lastMonth) {
    throw new Error("Recent revenue range could not be calculated.");
  }
  const [userStats, batchStats, paymentStats] = await Promise.all([
    users.aggregate<{
      totalUsers: number;
      totalOperators: number;
      operatorsAwaitingVerification: number;
    }>([
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          totalOperators: {
            $sum: { $cond: [{ $eq: ["$role", "operator"] }, 1, 0] },
          },
          operatorsAwaitingVerification: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$role", "operator"] },
                    { $ne: ["$isVerified", true] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      { $project: { _id: 0 } },
    ]).toArray(),
    BatchModel.aggregate<{ totalBatches: number }>([
      { $group: { _id: null, totalBatches: { $sum: 1 } } },
      { $project: { _id: 0 } },
    ]).exec(),
    PaymentModel.aggregate<{
      revenue: Array<{ value: number }>;
      chart: Array<{ label: string; value: number; paymentCount: number }>;
      monthlyRevenue: Array<{
        _id: string;
        revenue: number;
        payments: number;
      }>;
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
                      $expr: { $eq: ["$_id", "$$batchId"] },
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
                paymentCount: { $sum: 1 },
              },
            },
            { $sort: { value: -1, _id: 1 } },
            { $project: { _id: 0, label: "$_id", value: 1, paymentCount: 1 } },
          ],
          monthlyRevenue: [
            {
              $match: {
                createdAt: { $gte: firstMonth.startAt, $lt: lastMonth.endAt },
              },
            },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m",
                    date: "$createdAt",
                    timezone: "Asia/Dhaka",
                  },
                },
                revenue: { $sum: "$amount" },
                payments: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]).exec(),
  ]);

  const userOverview = userStats[0];
  const stats = paymentStats[0];
  const monthlyRevenueByMonth = new Map(
    stats?.monthlyRevenue.map((month) => [month._id, month]) ?? [],
  );
  return {
    totalUsers: userOverview?.totalUsers ?? 0,
    totalOperators: userOverview?.totalOperators ?? 0,
    operatorsAwaitingVerification:
      userOverview?.operatorsAwaitingVerification ?? 0,
    totalBatches: batchStats[0]?.totalBatches ?? 0,
    totalRevenue: stats?.revenue[0]?.value ?? 0,
    chart: stats?.chart ?? [],
    monthlyRevenue: months.map(({ key, label }) => ({
      label,
      revenue: monthlyRevenueByMonth.get(key)?.revenue ?? 0,
      payments: monthlyRevenueByMonth.get(key)?.payments ?? 0,
    })),
  };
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

export type DeleteAdminUserResult =
  | "not_found"
  | "self"
  | "last_admin"
  | "operator_has_batches"
  | "deleted";

export async function deleteAdminUser(
  id: string,
  actorId: string,
): Promise<DeleteAdminUserResult> {
  const collection = getUserCollection();
  const user = await collection.findOne(getUserIdFilter(id), {
    projection: { _id: 1, id: 1, role: 1, email: 1 },
  });
  if (!user) return "not_found";

  const userId = user.id ?? user._id?.toString();
  if (!userId) throw new Error("The user account has no valid identifier.");
  if (userId === actorId) return "self";

  if (
    user.role === "admin" &&
    (await collection.countDocuments({ role: "admin" })) <= 1
  ) {
    return "last_admin";
  }

  if (user.role === "operator") {
    const batchOwners: Array<Record<string, string>> = [{ operatorId: userId }];
    if (user.email) {
      batchOwners.push({ operatorEmail: user.email.toLowerCase() });
    }
    if (await BatchModel.exists({ $or: batchOwners })) {
      return "operator_has_batches";
    }
  }

  const context = await auth.$context;
  await context.internalAdapter.deleteUser(userId);

  if (await collection.findOne(getUserIdFilter(userId), { projection: { _id: 1 } })) {
    throw new Error("The user account could not be deleted.");
  }

  return "deleted";
}

export async function getAdminBatches(status?: string) {
  const filter = status && status !== "all" ? { status } : {};
  const [batches, sales] = await Promise.all([
    BatchModel.find(filter)
      .sort({ createdAt: -1 })
      .lean()
      .exec(),
    PaymentModel.aggregate<{ _id: mongoose.Types.ObjectId; soldKg: number }>([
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
  const soldByBatch = new Map(sales.map((sale) => [sale._id.toString(), sale.soldKg]));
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

export async function deleteAdminBatch(batchId: string) {
  const batch = await BatchModel.findById(batchId).select("_id").lean().exec();
  if (!batch) return "not_found" as const;

  const protectedOrder = await OrderModel.exists({
    batchId,
    status: { $in: ["confirmed", "dispatched", "delivered"] },
  }).exec();
  if (protectedOrder) return "has_orders" as const;

  const result = await BatchModel.deleteOne({ _id: batchId }).exec();
  return result.deletedCount === 1 ? "deleted" as const : "not_found" as const;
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
                $expr: { $eq: ["$_id", "$$batchId"] },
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
      batchId: transaction.batchId.toString(),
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
