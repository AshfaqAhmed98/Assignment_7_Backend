import mongoose from "mongoose";

export function getHealthStatus() {
  const databaseConnected = mongoose.connection.readyState === 1;

  return {
    status: databaseConnected ? "ok" : "unavailable",
    database: databaseConnected ? "connected" : "disconnected",
  } as const;
}
