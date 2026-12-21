import app from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";

async function startServer(): Promise<void> {
  await connectDatabase();

  app.listen(env.port, "0.0.0.0", () => {
    console.log(`KrishiHaat API listening on port ${env.port}.`);
  });
}

void startServer().catch((error: unknown) => {
  console.error("Failed to start KrishiHaat API:", error);
  process.exit(1);
});
