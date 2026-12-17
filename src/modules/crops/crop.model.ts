import mongoose, { Schema } from "mongoose";

export type CropStatus = "active" | "inactive";

export interface Crop {
  imageUrl: string;
  name: string;
  nameKey: string;
  category: string;
  season: string;
  status: CropStatus;
  createdAt: Date;
  updatedAt: Date;
}

const cropSchema = new Schema<Crop>(
  {
    imageUrl: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, unique: true, trim: true },
    category: { type: String, required: true, trim: true },
    season: { type: String, required: true, trim: true },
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
