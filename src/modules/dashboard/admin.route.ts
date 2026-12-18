import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middleware/auth.middleware.js";
import {
  createAdminCrop,
  deleteAdminCrop,
  getAdminBatches,
  getAdminOverview,
  getAdminTransactions,
  getAdminUsers,
  listAdminCrops,
  updateAdminCrop,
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
adminRoute.patch("/users/:id/verification", updateOperatorVerification);
adminRoute.get("/batches", getAdminBatches);
adminRoute.get("/transactions", getAdminTransactions);
