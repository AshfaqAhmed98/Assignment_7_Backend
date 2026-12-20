import mongoose, { Schema } from "mongoose";

export type CropStatus = "active" | "inactive";
export const cropCategories = [
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
] as const;
export type CropCategory = (typeof cropCategories)[number];

export interface Crop {
  imageUrl: string;
  name: string;
  nameKey: string;
  category: CropCategory;
  season: string;
  description: string;
  status: CropStatus;
  createdAt: Date;
  updatedAt: Date;
}

const cropSchema = new Schema<Crop>(
  {
    imageUrl: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, unique: true, trim: true },
    category: { type: String, required: true, enum: cropCategories, trim: true },
    season: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
      required: true,
    },
  },
  { timestamps: true },
);

cropSchema.index({ status: 1, name: 1 });

export const CropModel =
  mongoose.models.Crop ?? mongoose.model<Crop>("Crop", cropSchema);
