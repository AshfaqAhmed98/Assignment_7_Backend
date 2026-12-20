import { CropModel } from "./crop.model.js";
import type { CropCategory } from "./crop.model.js";
import mongoose from "mongoose";
import { BatchModel } from "../batches/batch.model.js";

export type CropInput = {
  imageUrl: string;
  name: string;
  category: CropCategory;
  season: string;
  description?: string;
  status: "active" | "inactive";
};

function formatCrop(crop: {
  _id: mongoose.Types.ObjectId;
  imageUrl: string;
  name: string;
  category: CropInput["category"];
  season: string;
  description?: string;
  status: "active" | "inactive";
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: crop._id.toString(),
    imageUrl: crop.imageUrl,
    name: crop.name,
    category: crop.category,
    season: crop.season,
    description: crop.description ?? "",
    status: crop.status,
    createdAt: crop.createdAt.toISOString(),
    updatedAt: crop.updatedAt.toISOString(),
  };
}

export async function listPublicCrops() {
  const crops = await CropModel.find({ status: "active" })
    .sort({ name: 1 })
    .select("imageUrl name category season description")
    .lean()
    .exec();

  return crops.map((crop) => ({
    id: crop._id.toString(),
    imageUrl: crop.imageUrl,
    name: crop.name,
    category: crop.category,
    season: crop.season,
    description: crop.description ?? "",
  }));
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
        { $or: [{ cropId: crop._id }, { cropName: crop.name }] },
        {
          $set: {
            cropId: crop._id,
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
  if (
    await BatchModel.exists({
      $or: [{ cropId: crop._id }, { cropName: crop.name }],
    }).exec()
  ) {
    return "referenced" as const;
  }
  await CropModel.deleteOne({ _id: id }).exec();
  return "deleted" as const;
}
