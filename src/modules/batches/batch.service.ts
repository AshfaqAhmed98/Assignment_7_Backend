import { BatchModel } from "./batch.model.js";
import mongoose from "mongoose";
import type { HarvestBatch } from "./batch.model.js";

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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildOpenBatchQuery(filters: BatchListFilters, featuredOnly = false) {
  const query: mongoose.QueryFilter<HarvestBatch> = {
    status: "open",
  };
  if (featuredOnly) query.availableKg = { $gt: 0 };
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

function serializeOpenBatch(batch: OpenBatchRecord) {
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
    isDemo: batch.isDemo ?? false,
  };
}

async function findOpenBatches(
  featuredOnly: boolean,
  filters: BatchListFilters = {},
) {
  const { query, sort } = buildOpenBatchQuery(filters, featuredOnly);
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

  return batches.map(serializeOpenBatch);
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

  return {
    batches: pageBatches.map(serializeOpenBatch),
    total,
    page,
    totalPages,
  };
}

export function getFeaturedOpenBatches() {
  return findOpenBatches(true);
}

export async function getBatchFilterOptions() {
  const [categories, districts] = await Promise.all([
    BatchModel.distinct("category", { status: "open" }).exec(),
    BatchModel.distinct("district", { status: "open" }).exec(),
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

  const batch = await BatchModel.findById(id)
    .select(
      "_id title cropName category description imageUrl district harvestDate pricePerKg availableKg totalKg minimumOrderKg deliveryCharge farmName operatorName status isDemo",
    )
    .lean()
    .exec();

  if (!batch) {
    return null;
  }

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
    operatorName: batch.operatorName ?? batch.farmName,
    status: batch.status,
    isDemo: batch.isDemo ?? false,
  };
}
