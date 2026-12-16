import mongoose from "mongoose";
import { authMongoClient } from "./auth-database.js";
import { env } from "./env.js";

export async function connectDatabase(): Promise<void> {
  await Promise.all([mongoose.connect(env.mongoUri), authMongoClient.connect()]);
  console.log("Connected to MongoDB.");
}
