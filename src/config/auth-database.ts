import { MongoClient } from "mongodb";
import { env } from "./env.js";

export const authMongoClient = new MongoClient(env.mongoUri);
export const authDatabase = authMongoClient.db();
