import { setServers } from "node:dns";
import mongoose from "mongoose";
import { authMongoClient } from "./auth-database.js";
import { env } from "./env.js";

export async function connectDatabase(): Promise<void> {
  if (env.mongoDnsServers.length > 0) {
    setServers(env.mongoDnsServers);
  }

  await Promise.all([mongoose.connect(env.mongoUri), authMongoClient.connect()]);
  console.log("Connected to MongoDB.");
}
