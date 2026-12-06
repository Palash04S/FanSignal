import { config } from "./config.js";
import { MongoRepository } from "./db/mongoRepository.js";
import { seedDatabase } from "./seed/seed.js";
import { createApp } from "./app.js";
import { chooseProvider } from "./services/ai.js";

async function main() {
  if (!config.mongoUri) {
    console.error(
      "[fansignal] MONGODB_URI is not set. Copy server/.env.example to server/.env and add your connection string.",
    );
    process.exit(1);
  }
  const repo = new MongoRepository(config.mongoUri, config.mongoDb);
  try {
    await repo.connect();
  } catch (err) {
    console.error(
      "[fansignal] Could not connect to MongoDB. Check MONGODB_URI in server/.env " +
        "(and, for Atlas, that your IP address is allowed in Network Access).\n" +
        String(err?.message || err),
    );
    process.exit(1);
  }
  console.log(`[fansignal] Connected to MongoDB database "${config.mongoDb}"`);

  await repo.ensureIndexes();
  if (config.seedOnStart) {
    const counts = await seedDatabase(repo);
    console.log("[fansignal] Demo catalogue seeded:", counts);
  }

  const provider = chooseProvider(config.ai);
  console.log(`[fansignal] Why It Matters: ${provider ? "AI via " + provider : "rule-based (no AI key set)"}`);

  const app = createApp({ repo, config });
  const server = app.listen(config.port, config.host, () => {
    console.log(`[fansignal] Open http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    server.close();
    await repo.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
