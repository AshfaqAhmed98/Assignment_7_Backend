import { OrderModel, type OrderStatus } from "../orders/order.model.js";
import { PaymentModel } from "../payments/payment.model.js";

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
      "_id batchId batchTitle batchImageUrl farmName harvestDate quantityKg totalAmount status paymentStatus createdAt",
    )
    .lean()
    .exec();

  return orders.map((order) => ({
    id: order._id.toString(),
    batchId: order.batchId,
    batchTitle: order.batchTitle,
    batchImageUrl: order.batchImageUrl ?? "",
    farmName: order.farmName ?? "Farm details unavailable",
    harvestDate: order.harvestDate?.toISOString() ?? null,
    quantityKg: order.quantityKg,
    totalAmount: order.totalAmount,
    status: order.status,
    paymentStatus: order.paymentStatus,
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
