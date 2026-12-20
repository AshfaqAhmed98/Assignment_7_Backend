import mongoose, { Schema } from "mongoose";

export type PaymentRecordStatus =
  | "PENDING"
  | "VALID"
  | "FAILED"
  | "CANCELLED"
  | "REFUND_PENDING";

export type PaymentMethod = "SSLCommerz" | "Stripe";

export interface PaymentRecord {
  orderId: mongoose.Types.ObjectId;
  buyerId: string;
  buyerEmail: string;
  operatorEmail: string;
  batchId: mongoose.Types.ObjectId;
  batchTitle: string;
  cropName: string;
  valId?: string;
  amount: number;
  currency: "BDT";
  cardType?: string;
  tranId: string;
  method: PaymentMethod;
  providerSessionId?: string;
  status: PaymentRecordStatus;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<PaymentRecord>(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "HarvestOrder",
      required: true,
      index: true,
    },
    buyerId: { type: String, required: true, index: true },
    buyerEmail: { type: String, required: true, lowercase: true, trim: true },
    operatorEmail: { type: String, default: "", lowercase: true, trim: true },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "HarvestBatch",
      required: true,
    },
    batchTitle: { type: String, required: true },
    cropName: { type: String, required: true },
    valId: { type: String, trim: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ["BDT"], default: "BDT", required: true },
    cardType: { type: String, trim: true },
    tranId: { type: String, required: true, unique: true, index: true },
    method: {
      type: String,
      enum: ["SSLCommerz", "Stripe"],
      default: "SSLCommerz",
      required: true,
    },
    providerSessionId: { type: String },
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
