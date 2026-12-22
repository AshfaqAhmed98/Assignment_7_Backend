import { Router } from "express";
import {
  createAdminCrop,
  deleteAdminCrop,
  listAdminCrops,
  updateAdminCrop,
} from "../crops/crop.controller.js";
import { verifyAdmin, verifyToken } from "../../middleware/auth.middleware.js";
import {
  getAdminBatches,
  getAdminOverview,
  getAdminTransactions,
  getAdminUsers,
  deleteAdminBatch,
  deleteAdminUser,
  updateOperatorVerification,
} from "./admin.controller.js";

export const adminRoute = Router();

adminRoute.use(verifyToken, verifyAdmin);
adminRoute.get("/overview", getAdminOverview);
adminRoute.get("/crops", listAdminCrops);
adminRoute.post("/crops", createAdminCrop);
adminRoute.patch("/crops/:id", updateAdminCrop);
adminRoute.delete("/crops/:id", deleteAdminCrop);
adminRoute.get("/users", getAdminUsers);
adminRoute.delete("/users/:id", deleteAdminUser);
adminRoute.patch("/users/:id/verification", updateOperatorVerification);
adminRoute.get("/batches", getAdminBatches);
adminRoute.delete("/batches/:id", deleteAdminBatch);
adminRoute.get("/transactions", getAdminTransactions);
