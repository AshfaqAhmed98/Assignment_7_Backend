import mongoose, { Schema } from "mongoose";

export type PaymentRecordStatus =
  | "PENDING"
  | "VALID"
  | "FAILED"
  | "CANCELLED"
  | "REFUND_PENDING";

export interface PaymentRecord {
  orderId: string;
  buyerId: string;
  batchId: string;
  batchTitle: string;
  cropName: string;
  amount: number;
  tranId: string;
  method: "SSLCommerz";
  status: PaymentRecordStatus;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<PaymentRecord>(
  {
    orderId: { type: String, required: true, index: true },
    buyerId: { type: String, required: true, index: true },
    batchId: { type: String, required: true },
    batchTitle: { type: String, required: true },
    cropName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    tranId: { type: String, required: true, unique: true, index: true },
    method: { type: String, enum: ["SSLCommerz"], default: "SSLCommerz", required: true },
    status: {
      type: String,
      enum: ["PENDING", "VALID", "FAILED", "CANCELLED", "REFUND_PENDING"],
      default: "PENDING",
      required: true,
    },
  },
  { timestamps: true },
);

export const PaymentModel =
  mongoose.models.PaymentRecord ??
  mongoose.model<PaymentRecord>("PaymentRecord", paymentSchema);
