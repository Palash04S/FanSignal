import { demoCatalog } from "./demoData.js";

/** Idempotent: safe to run on every start. User data is never touched. */
export async function seedDatabase(repo) {
  const catalog = demoCatalog();
  await repo.seedCatalog(catalog);
  return {
    teams: catalog.teams.length,
    matches: catalog.matches.length,
    players: catalog.players.length,
    events: catalog.events.length,
    scenarios: catalog.scenarios.length,
  };
}
