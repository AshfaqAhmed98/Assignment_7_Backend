import { app } from "./app";
import { connectDatabase } from "./config/database";
import { env } from "./config/env";

async function startServer(): Promise<void> {
  await connectDatabase();

  app.listen(env.port, () => {
    console.log(`KrishiHaat API listening on port ${env.port}.`);
  });
}

void startServer().catch((error: unknown) => {
  console.error("Failed to start KrishiHaat API:", error);
  process.exit(1);
});
