import mongoose, { Schema } from "mongoose";

export interface HarvestBatch {
  title: string;
  cropId: mongoose.Types.ObjectId;
  cropName: string;
  category?: string;
  description?: string;
  imageUrl: string;
  district: string;
  harvestDate: Date;
  pricePerKg: number;
  availableKg: number;
  totalKg?: number;
  minimumOrderKg?: number;
  deliveryCharge?: number;
  farmName: string;
  operatorId?: string;
  operatorName?: string;
  operatorEmail?: string;
  status:
    | "open"
    | "closed"
    | "completed"
    | "dispatched"
    | "delivered"
    | "cancelled";
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<HarvestBatch>(
  {
    title: { type: String, required: true, trim: true },
    cropId: {
      type: Schema.Types.ObjectId,
      ref: "Crop",
      required: true,
      index: true,
    },
    cropName: { type: String, required: true, trim: true },
    category: { type: String, default: "Produce", trim: true },
    description: { type: String, default: "", trim: true },
    imageUrl: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
    harvestDate: { type: Date, required: true },
    pricePerKg: { type: Number, required: true, min: 0 },
    availableKg: { type: Number, required: true, min: 0 },
    totalKg: { type: Number, min: 0 },
    minimumOrderKg: { type: Number, default: 1, min: 0 },
    deliveryCharge: { type: Number, default: 0, min: 0 },
    farmName: { type: String, required: true, trim: true },
    operatorId: { type: String, index: true },
    operatorName: { type: String, trim: true },
    operatorEmail: { type: String, lowercase: true, trim: true },
    status: {
      type: String,
      enum: ["open", "closed", "completed", "dispatched", "delivered", "cancelled"],
      default: "open",
      required: true,
    },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const BatchModel =
  mongoose.models.HarvestBatch ??
  mongoose.model<HarvestBatch>("HarvestBatch", batchSchema);
