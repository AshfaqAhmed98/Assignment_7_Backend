import mongoose from "mongoose";
import { BatchModel } from "../batches/batch.model.js";
import { OrderModel, type OrderStatus } from "../orders/order.model.js";
import { PaymentModel } from "../payments/payment.model.js";
import { CropModel } from "../crops/crop.model.js";

export type OperatorBatchInput = {
  cropName: string;
  title: string;
  description: string;
  imageUrl: string;
  district: string;
  harvestDate: Date;
  totalKg: number;
  pricePerKg: number;
  minimumOrderKg: number;
  deliveryCharge: number;
};

export async function getActiveCrops() {
  const crops = await CropModel.find({ status: "active" })
    .sort({ name: 1 })
    .select("name")
    .lean()
    .exec();
  return crops.map((crop) => crop.name);
}

function formatOperatorBatch(batch: {
  _id: mongoose.Types.ObjectId;
  title: string;
  cropName: string;
  category?: string;
  description?: string;
  imageUrl: string;
  district: string;
  harvestDate: Date;
  totalKg?: number;
  availableKg: number;
  pricePerKg: number;
  minimumOrderKg?: number;
  deliveryCharge?: number;
  status: string;
}, soldKg: number) {
  const totalKg = batch.totalKg ?? batch.availableKg;
  return {
    id: batch._id.toString(),
    title: batch.title,
    cropName: batch.cropName,
    category: batch.category ?? "Produce",
    description: batch.description ?? "",
    imageUrl: batch.imageUrl,
    district: batch.district,
    harvestDate: batch.harvestDate.toISOString(),
    totalKg,
    availableKg: Math.max(totalKg - soldKg, 0),
    soldKg,
    pricePerKg: batch.pricePerKg,
    minimumOrderKg: batch.minimumOrderKg ?? 1,
    deliveryCharge: batch.deliveryCharge ?? 0,
    status: batch.status,
  };
}

async function getValidSalesByBatchIds(batchIds: mongoose.Types.ObjectId[]) {
  const sales = new Map<string, { totalKgSold: number; revenue: number }>();
  if (batchIds.length === 0) return sales;

  const aggregatedSales = await PaymentModel.aggregate<{
    _id: mongoose.Types.ObjectId;
    totalKgSold: number;
    revenue: number;
  }>([
    { $match: { batchId: { $in: batchIds }, status: "VALID" } },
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
        totalKgSold: { $sum: "$order.quantityKg" },
        revenue: { $sum: "$amount" },
      },
    },
  ]).exec();

  for (const sale of aggregatedSales) {
    sales.set(sale._id.toString(), {
      totalKgSold: sale.totalKgSold,
      revenue: sale.revenue,
    });
  }
  return sales;
}

export async function getOperatorOverview(operatorId: string) {
  const [overview] = await BatchModel.aggregate<{
    totalBatches: number;
    openBatches: number;
    totalKgSold: number;
    totalRevenue: number;
  }>([
    { $match: { operatorId } },
    {
      $lookup: {
        from: PaymentModel.collection.name,
        let: { batchId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$batchId", "$$batchId"] },
                  { $eq: ["$status", "VALID"] },
                ],
              },
            },
          },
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
              _id: null,
              totalKgSold: { $sum: "$order.quantityKg" },
              totalRevenue: { $sum: "$amount" },
            },
          },
        ],
        as: "sales",
      },
    },
    { $unwind: { path: "$sales", preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: null,
        totalBatches: { $sum: 1 },
        openBatches: {
          $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] },
        },
        totalKgSold: { $sum: { $ifNull: ["$sales.totalKgSold", 0] } },
        totalRevenue: { $sum: { $ifNull: ["$sales.totalRevenue", 0] } },
      },
    },
    { $project: { _id: 0 } },
  ]).exec();

  return overview ?? {
    totalBatches: 0,
    openBatches: 0,
    totalKgSold: 0,
    totalRevenue: 0,
  };
}

export async function getOperatorBatches(operatorId: string) {
  const batches = await BatchModel.find({ operatorId })
    .sort({ createdAt: -1 })
    .select(
      "_id title cropName category description imageUrl district harvestDate totalKg availableKg pricePerKg minimumOrderKg deliveryCharge status",
    )
    .lean()
    .exec();
  const sales = await getValidSalesByBatchIds(
    batches.map((batch) => batch._id),
  );
  return batches.map((batch) =>
    formatOperatorBatch(
      batch,
      sales.get(batch._id.toString())?.totalKgSold ?? 0,
    ),
  );
}

export async function createOperatorBatch(
  operatorId: string,
  operatorName: string,
  operatorEmail: string,
  farmName: string,
  input: OperatorBatchInput,
) {
  const crop = await CropModel.findOne({
    name: input.cropName,
    status: "active",
  })
    .select("_id category")
    .lean()
    .exec();
  if (!crop) return null;

  const batch = await BatchModel.create({
    ...input,
    cropId: crop._id,
    category: crop.category,
    availableKg: input.totalKg,
    farmName,
    operatorId,
    operatorName,
    operatorEmail,
    status: "open",
  });
  return formatOperatorBatch(batch.toObject(), 0);
}

export async function updateOperatorBatch(
  operatorId: string,
  batchId: string,
  input: OperatorBatchInput,
) {
  const crop = await CropModel.findOne({
    name: input.cropName,
    status: "active",
  })
    .select("_id category")
    .lean()
    .exec();
  if (!crop) return { kind: "inactive_crop" as const };

  const batch = await BatchModel.findOne({ _id: batchId, operatorId }).exec();
  if (!batch) return { kind: "not_found" as const };
  if (batch.status !== "open") return { kind: "not_open" as const };

  const sales = await getValidSalesByBatchIds([new mongoose.Types.ObjectId(batchId)]);
  const soldKg = sales.get(batchId)?.totalKgSold ?? 0;
  if (input.totalKg < soldKg) return { kind: "below_sold" as const, soldKg };

  const updatedBatch = await BatchModel.findOneAndUpdate(
    {
      _id: batchId,
      operatorId,
      status: "open",
      availableKg: batch.availableKg,
      ...(batch.totalKg === undefined
        ? { totalKg: { $exists: false } }
        : { totalKg: batch.totalKg }),
    },
    {
      $set: {
        ...input,
        cropId: crop._id,
        category: crop.category,
        availableKg: input.totalKg - soldKg,
      },
    },
    { new: true, runValidators: true },
  )
    .lean()
    .exec();
  if (!updatedBatch) return { kind: "conflict" as const };
  return { kind: "updated" as const, batch: formatOperatorBatch(updatedBatch, soldKg) };
}

export async function deleteOperatorBatch(operatorId: string, batchId: string) {
  const batch = await BatchModel.findOne({ _id: batchId, operatorId }).lean().exec();
  if (!batch) return "not_found" as const;

  const protectedOrder = await OrderModel.exists({
    batchId,
    status: { $in: ["confirmed", "dispatched", "delivered"] },
  }).exec();
  if (protectedOrder) return "has_orders" as const;

  await BatchModel.deleteOne({ _id: batchId, operatorId }).exec();
  return "deleted" as const;
}

export async function updateOperatorBatchStatus(
  operatorId: string,
  batchId: string,
  action: "dispatched" | "delivered" | "cancelled",
) {
  const batch = await BatchModel.findOne({ _id: batchId, operatorId }).exec();
  if (!batch) return "not_found" as const;

  const allowed =
    (action === "dispatched" && batch.status === "open") ||
    (action === "delivered" && batch.status === "dispatched") ||
    (action === "cancelled" && batch.status === "open");
  if (!allowed) return "invalid_transition" as const;

  const previousStatus = action === "delivered" ? "dispatched" : "open";
  const statusUpdate = await BatchModel.updateOne(
    { _id: batchId, operatorId, status: previousStatus },
    { $set: { status: action } },
  ).exec();
  if (statusUpdate.modifiedCount !== 1) return "invalid_transition" as const;

  if (action === "dispatched" || action === "delivered") {
    const previousOrderStatus = action === "dispatched" ? "confirmed" : "dispatched";
    await OrderModel.updateMany(
      { batchId, status: previousOrderStatus, paymentStatus: "paid" },
      { $set: { status: action } },
    ).exec();
    return "updated" as const;
  }

  const paidOrders = await OrderModel.find({ batchId, paymentStatus: "paid" })
    .select("tranId")
    .lean()
    .exec();
  const paidTranIds = paidOrders.map((order) => order.tranId);

  await Promise.all([
    OrderModel.updateMany(
      { batchId, paymentStatus: "paid" },
      { $set: { status: "cancelled", paymentStatus: "refund_pending" } },
    ).exec(),
    OrderModel.updateMany(
      { batchId, paymentStatus: { $ne: "paid" } },
      { $set: { status: "cancelled", paymentStatus: "cancelled" } },
    ).exec(),
    PaymentModel.updateMany(
      { batchId, status: "PENDING" },
      { $set: { status: "CANCELLED" } },
    ).exec(),
    ...(paidTranIds.length > 0
      ? [
          PaymentModel.updateMany(
            { batchId, tranId: { $in: paidTranIds }, status: { $in: ["VALID", "PENDING"] } },
            { $set: { status: "REFUND_PENDING" } },
          ).exec(),
        ]
      : []),
  ]);
  return "updated" as const;
}

export async function getOperatorBatchOrders(operatorId: string, batchId: string) {
  const batch = await BatchModel.findOne({ _id: batchId, operatorId })
    .select(
      "_id title cropName category description imageUrl district harvestDate totalKg availableKg pricePerKg minimumOrderKg deliveryCharge status",
    )
    .lean()
    .exec();
  if (!batch) return null;

  const [orders, salesByBatch] = await Promise.all([
    OrderModel.find({ batchId })
      .sort({ createdAt: -1 })
      .select(
        "_id buyerName phone deliveryDistrict deliveryAddress quantityKg totalAmount status paymentStatus createdAt",
      )
      .lean()
      .exec(),
    getValidSalesByBatchIds([new mongoose.Types.ObjectId(batchId)]),
  ]);
  const sales = salesByBatch.get(batchId);
  const totalKgSold = sales?.totalKgSold ?? 0;
  const totalKg = batch.totalKg ?? batch.availableKg;
  return {
    batch: formatOperatorBatch(batch, totalKgSold),
    summary: {
      totalOrders: orders.length,
      totalKgSold,
      kgLeft: Math.max(totalKg - totalKgSold, 0),
      revenue: sales?.revenue ?? 0,
    },
    orders: orders.map((order) => ({
      id: order._id.toString(),
      buyerName: order.buyerName,
      phone: order.phone,
      deliveryDistrict: order.deliveryDistrict,
      deliveryAddress: order.deliveryAddress,
      quantityKg: order.quantityKg,
      totalAmount: order.totalAmount,
      status: order.status,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt.toISOString(),
    })),
  };
}

type BuyerOverview = {
  totalOrders: number;
  activeOrders: number;
  totalKgPurchased: number;
  totalSpent: number;
};

const emptyBuyerOverview: BuyerOverview = {
  totalOrders: 0,
  activeOrders: 0,
  totalKgPurchased: 0,
  totalSpent: 0,
};

export async function getBuyerOverview(buyerId: string): Promise<BuyerOverview> {
  const [overview] = await OrderModel.aggregate<BuyerOverview>([
    { $match: { buyerId } },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        activeOrders: {
          $sum: {
            $cond: [{ $in: ["$status", ["confirmed", "dispatched"]] }, 1, 0],
          },
        },
        totalKgPurchased: {
          $sum: {
            $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$quantityKg", 0],
          },
        },
        totalSpent: {
          $sum: {
            $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0],
          },
        },
      },
    },
    { $project: { _id: 0 } },
  ]);
  return overview ?? emptyBuyerOverview;
}

const orderStatuses: OrderStatus[] = [
  "pending",
  "confirmed",
  "dispatched",
  "delivered",
  "cancelled",
  "failed",
];

export async function getBuyerOrders(buyerId: string, requestedStatus?: string) {
  const filter: Record<string, unknown> = { buyerId };
  if (requestedStatus && requestedStatus !== "all") {
    if (
      !orderStatuses.some((status) => status === requestedStatus)
    ) {
      return null;
    }
    if (requestedStatus === "failed") {
      filter.$or = [{ status: "failed" }, { paymentStatus: "failed" }];
    } else {
      filter.status = requestedStatus;
    }
  }

  const orders = await OrderModel.find(filter)
    .sort({ createdAt: -1 })
    .select(
      "_id batchId batchTitle batchImageUrl farmName harvestDate quantityKg totalAmount tranId status paymentStatus review createdAt",
    )
    .lean()
    .exec();

  return orders.map((order) => ({
    id: order._id.toString(),
    batchId: order.batchId.toString(),
    batchTitle: order.batchTitle,
    batchImageUrl: order.batchImageUrl ?? "",
    farmName: order.farmName ?? "Farm details unavailable",
    harvestDate: order.harvestDate?.toISOString() ?? null,
    quantityKg: order.quantityKg,
    totalAmount: order.totalAmount,
    tranId: order.tranId,
    status: order.status,
    paymentStatus: order.paymentStatus,
    review: order.review
      ? {
          rating: order.review.rating,
          comment: order.review.comment,
        }
      : null,
    createdAt: order.createdAt.toISOString(),
  }));
}

export async function getBuyerPayments(buyerId: string) {
  const payments = await PaymentModel.find({ buyerId })
    .sort({ createdAt: -1 })
    .select("_id batchTitle cropName amount tranId method status createdAt")
    .lean()
    .exec();

  return payments.map((payment) => ({
    id: payment._id.toString(),
    batchTitle: payment.batchTitle,
    cropName: payment.cropName,
    amount: payment.amount,
    tranId: payment.tranId,
    method: payment.method,
    status: payment.status,
    createdAt: payment.createdAt.toISOString(),
  }));
}
