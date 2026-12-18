import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middleware/auth.middleware.js";
import {
  createAdminCrop,
  deleteAdminCrop,
  listAdminCrops,
  listPublicCrops,
  updateAdminCrop,
} from "./crop.controller.js";

export const cropRoute = Router();

cropRoute.get("/", listPublicCrops);
cropRoute.use(verifyToken, verifyAdmin);
cropRoute.get("/admin", listAdminCrops);
cropRoute.post("/", createAdminCrop);
cropRoute.patch("/:id", updateAdminCrop);
cropRoute.delete("/:id", deleteAdminCrop);
