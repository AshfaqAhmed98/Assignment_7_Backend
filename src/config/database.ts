import { setServers } from "node:dns";
import mongoose from "mongoose";
import { authMongoClient } from "./auth-database.js";
import { env } from "./env.js";

let connectionPromise: Promise<void> | undefined;

export function connectDatabase(): Promise<void> {
  if (!connectionPromise) {
    connectionPromise = (async () => {
      if (env.mongoDnsServers.length > 0) {
        setServers(env.mongoDnsServers);
      }

      await Promise.all([mongoose.connect(env.mongoUri), authMongoClient.connect()]);
      console.log("Connected to MongoDB.");
    })().catch((error: unknown) => {
      connectionPromise = undefined;
      throw error;
    });
  }

  return connectionPromise;
}
