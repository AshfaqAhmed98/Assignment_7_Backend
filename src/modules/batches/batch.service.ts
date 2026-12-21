import { BatchModel } from "./batch.model.js";
import mongoose from "mongoose";
import type { HarvestBatch } from "./batch.model.js";
import { OrderModel } from "../orders/order.model.js";

export type BatchListFilters = {
  search?: string;
  category?: string;
  district?: string;
  sort?: "price-asc" | "price-desc" | "harvest-date-asc";
  page?: number;
  limit?: number;
};

type OpenBatchRecord = {
  _id: mongoose.Types.ObjectId;
  title: string;
  cropName: string;
  imageUrl: string;
  district: string;
  harvestDate: Date;
  pricePerKg: number;
  availableKg: number;
  farmName: string;
  isDemo?: boolean;
};

type FarmRating = {
  average: number;
  count: number;
};

async function getFarmRatings(farmNames: string[]) {
  const ratings = new Map<string, FarmRating>();
  const names = [...new Set(farmNames)];
  if (names.length === 0) return ratings;

  const summaries = await OrderModel.aggregate<{
    _id: string;
    average: number;
    count: number;
  }>([
    {
      $match: {
        farmName: { $in: names },
        status: "delivered",
        paymentStatus: "paid",
        "review.rating": { $type: "number" },
      },
    },
    {
      $group: {
        _id: "$farmName",
        average: { $avg: "$review.rating" },
        count: { $sum: 1 },
      },
    },
  ]).exec();

  for (const summary of summaries) {
    ratings.set(summary._id, {
      average: Math.round(summary.average * 10) / 10,
      count: summary.count,
    });
  }
  return ratings;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildOpenBatchQuery(filters: BatchListFilters) {
  const query: mongoose.QueryFilter<HarvestBatch> = {
    status: "open",
    availableKg: { $gt: 0 },
    isDemo: { $ne: true },
    operatorEmail: { $exists: true, $nin: ["", null] },
  };
  if (filters.search) {
    const search = new RegExp(escapeRegex(filters.search), "i");
    query.$or = [{ title: search }, { cropName: search }];
  }
  if (filters.category) query.category = filters.category;
  if (filters.district) query.district = filters.district;

  const sort: Record<string, mongoose.SortOrder> = filters.sort === "price-asc"
    ? { pricePerKg: 1, _id: 1 }
    : filters.sort === "price-desc"
      ? { pricePerKg: -1, _id: 1 }
      : filters.sort === "harvest-date-asc"
        ? { harvestDate: 1, _id: 1 }
        : { createdAt: -1 };

  return { query, sort };
}

function serializeOpenBatch(batch: OpenBatchRecord, ratings: Map<string, FarmRating>) {
  return {
    id: batch._id.toString(),
    title: batch.title,
    cropName: batch.cropName,
    imageUrl: batch.imageUrl,
    district: batch.district,
    harvestDate: batch.harvestDate.toISOString(),
    pricePerKg: batch.pricePerKg,
    availableKg: batch.availableKg,
    farmName: batch.farmName,
    rating: ratings.get(batch.farmName) ?? { average: 0, count: 0 },
    isDemo: batch.isDemo ?? false,
  };
}

async function findOpenBatches(
  featuredOnly: boolean,
  filters: BatchListFilters = {},
) {
  const { query, sort } = buildOpenBatchQuery(filters);
  let request = BatchModel.find(query)
    .sort(sort)
    .select(
      "_id title cropName imageUrl district harvestDate pricePerKg availableKg farmName isDemo",
    )
    .lean();

  if (featuredOnly) {
    request = request.limit(6);
  }

  const batches = await request.exec();
  const ratings = await getFarmRatings(batches.map((batch) => batch.farmName));

  return batches.map((batch) => serializeOpenBatch(batch, ratings));
}

export async function getOpenBatches(filters: BatchListFilters = {}) {
  const pageSize = filters.limit ?? 9;
  const requestedPage = filters.page ?? 1;
  const { query, sort } = buildOpenBatchQuery(filters);
  const [initialBatches, total] = await Promise.all([
    BatchModel.find(query)
      .sort(sort)
      .skip((requestedPage - 1) * pageSize)
      .limit(pageSize)
      .select(
        "_id title cropName imageUrl district harvestDate pricePerKg availableKg farmName isDemo",
      )
      .lean()
      .exec(),
    BatchModel.countDocuments(query).exec(),
  ]);
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const pageBatches =
    page === requestedPage
      ? initialBatches
      : await BatchModel.find(query)
          .sort(sort)
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .select(
            "_id title cropName imageUrl district harvestDate pricePerKg availableKg farmName isDemo",
          )
          .lean()
          .exec();

  const ratings = await getFarmRatings(pageBatches.map((batch) => batch.farmName));
  return {
    batches: pageBatches.map((batch) => serializeOpenBatch(batch, ratings)),
    total,
    page,
    totalPages,
  };
}

export function getFeaturedOpenBatches() {
  return findOpenBatches(true);
}

export async function getBatchFilterOptions() {
  const { query } = buildOpenBatchQuery({});
  const [categories, districts] = await Promise.all([
    BatchModel.distinct("category", query).exec(),
    BatchModel.distinct("district", query).exec(),
  ]);
  return {
    categories: categories.filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    ).sort((left, right) => left.localeCompare(right)),
    districts: districts.filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    ).sort((left, right) => left.localeCompare(right)),
  };
}

export async function getBatchDetails(id: string) {
  if (!mongoose.isValidObjectId(id)) {
    return null;
  }

  const batch = await BatchModel.findOne({
    _id: id,
    ...buildOpenBatchQuery({}).query,
  })
    .select(
      "_id title cropName category description imageUrl district harvestDate pricePerKg availableKg totalKg minimumOrderKg deliveryCharge farmName operatorName status isDemo",
    )
    .lean()
    .exec();

  if (!batch) {
    return null;
  }

  const ratings = await getFarmRatings([batch.farmName]);
  return {
    id: batch._id.toString(),
    title: batch.title,
    cropName: batch.cropName,
    category: batch.category ?? "Produce",
    description: batch.description ?? "",
    imageUrl: batch.imageUrl,
    district: batch.district,
    harvestDate: batch.harvestDate.toISOString(),
    pricePerKg: batch.pricePerKg,
    availableKg: batch.availableKg,
    totalKg: batch.totalKg ?? batch.availableKg,
    minimumOrderKg: batch.minimumOrderKg ?? 1,
    deliveryCharge: batch.deliveryCharge ?? 0,
    farmName: batch.farmName,
    rating: ratings.get(batch.farmName) ?? { average: 0, count: 0 },
    operatorName: batch.operatorName ?? batch.farmName,
    status: batch.status,
    isDemo: batch.isDemo ?? false,
  };
}
