import mongoose, { Schema } from "mongoose";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "dispatched"
  | "delivered"
  | "cancelled"
  | "failed";
export type OrderPaymentStatus =
  | "unpaid"
  | "paid"
  | "failed"
  | "cancelled"
  | "refund_pending";

export interface OrderReview {
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface HarvestOrder {
  batchId: mongoose.Types.ObjectId;
  batchTitle: string;
  cropName: string;
  batchImageUrl: string;
  farmName: string;
  operatorEmail: string;
  harvestDate: Date;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  phone: string;
  deliveryDistrict: string;
  deliveryAddress: string;
  quantityKg: number;
  pricePerKg: number;
  subtotalAmount: number;
  deliveryCharge: number;
  totalAmount: number;
  tranId: string;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  review?: OrderReview;
  createdAt: Date;
  updatedAt: Date;
}

const orderReviewSchema = new Schema<OrderReview>(
  {
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    comment: { type: String, required: true, trim: true, maxlength: 500 },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const orderSchema = new Schema<HarvestOrder>(
  {
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "HarvestBatch",
      required: true,
      index: true,
    },
    batchTitle: { type: String, required: true, trim: true },
    cropName: { type: String, required: true, trim: true },
    batchImageUrl: { type: String, default: "" },
    farmName: { type: String, default: "" },
    operatorEmail: { type: String, default: "", lowercase: true, trim: true },
    harvestDate: { type: Date },
    buyerId: { type: String, required: true, index: true },
    buyerName: { type: String, required: true, trim: true },
    buyerEmail: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    deliveryDistrict: { type: String, required: true, trim: true },
    deliveryAddress: { type: String, required: true, trim: true },
    quantityKg: { type: Number, required: true, min: 1, validate: Number.isInteger },
    pricePerKg: { type: Number, required: true, min: 0 },
    subtotalAmount: { type: Number, required: true, min: 0 },
    deliveryCharge: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    tranId: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ["pending", "confirmed", "dispatched", "delivered", "cancelled", "failed"],
      default: "pending",
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "failed", "cancelled", "refund_pending"],
      default: "unpaid",
      required: true,
    },
    review: { type: orderReviewSchema },
  },
  { timestamps: true },
);

export const OrderModel =
  mongoose.models.HarvestOrder ??
  mongoose.model<HarvestOrder>("HarvestOrder", orderSchema);
