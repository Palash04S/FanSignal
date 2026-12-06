// Usage: npm run seed  (creates indexes and loads the demo catalogue)
import { config } from "../src/config.js";
import { MongoRepository } from "../src/db/mongoRepository.js";
import { seedDatabase } from "../src/seed/seed.js";

const repo = new MongoRepository(config.mongoUri, config.mongoDb);
try {
  await repo.connect();
  await repo.ensureIndexes();
  console.log("Seeded:", await seedDatabase(repo));
} catch (err) {
  console.error("Seeding failed:", err?.message || err);
  process.exitCode = 1;
} finally {
  await repo.close().catch(() => {});
}
