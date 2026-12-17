import mongoose, { Schema } from "mongoose";

export interface HarvestBatch {
  title: string;
  cropName: string;
  imageUrl: string;
  district: string;
  harvestDate: Date;
  pricePerKg: number;
  availableKg: number;
  farmName: string;
  status: "open" | "closed" | "completed";
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<HarvestBatch>(
  {
    title: { type: String, required: true, trim: true },
    cropName: { type: String, required: true, trim: true },
    imageUrl: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
    harvestDate: { type: Date, required: true },
    pricePerKg: { type: Number, required: true, min: 0 },
    availableKg: { type: Number, required: true, min: 0 },
    farmName: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["open", "closed", "completed"],
      default: "open",
      required: true,
    },
  },
  { timestamps: true },
);

export const BatchModel =
  mongoose.models.HarvestBatch ??
  mongoose.model<HarvestBatch>("HarvestBatch", batchSchema);
