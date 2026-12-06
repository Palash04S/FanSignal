import { Router } from "express";
import { SPORTS } from "../seed/demoData.js";
import {
  snapshot,
  apiPlayers,
  recapEvents,
  replayEvents,
  selectableTeamNames,
  LEVELS,
} from "../services/snapshot.js";
import { getProfile, updatePreferences, setReplay } from "../services/profile.js";
import { explainEvent, explainStructuredContext, chooseProvider, verifyGemini } from "../services/ai.js";
import { simulateMatch } from "../services/intelligence.js";
import { fetchSource, HttpError, fetchFootballTeamSquad } from "../services/providers.js";
import { refreshLiveCatalog, footballDetailEvents, footballDetailPlayers } from "../services/liveData.js";
import { fetchFootballFixtureDetails } from "../services/providers.js";
import { rateLimit } from "../middleware/http.js";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function normaliseSearch(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ø", "o")
    .replaceAll("ı", "i");
}

export function createApiRouter({ repo, config, aiCall }) {
  const router = Router();
  const weights = config.priorityWeights;

  /** Everything one user sees, computed from MongoDB on every request. */
  async function load(userId) {
    let liveMetadata = null;
    if (config.dataMode === "live") {
      liveMetadata = await refreshLiveCatalog(repo, config);
    }
    const [catalog, profile] = await Promise.all([
      repo.loadCatalog(config.dataMode),
      getProfile(repo, userId),
    ]);
    const { matches, events } = snapshot(catalog, profile, weights);
    return { catalog, profile, matches, events, players: apiPlayers(catalog), liveMetadata };
  }

  // ------------------------------------------------------------------
  // Endpoints used by the web app
  // ------------------------------------------------------------------

  router.get("/dashboard", async (req, res) => {
    const { catalog, profile, matches, events, players, liveMetadata } = await load(req.userId);
    const mode = config.dataMode === "demo" ? "Demo" : "Live";
    res.json({
      matches,
      events,
      players,
      teams: catalog.teams,
      scenarios: catalog.scenarios,
      profile,
      mode,
      replayMax: config.dataMode === "demo" ? replayEvents(catalog).length : 0,
      data: liveMetadata ? {
        mode,
        sources: liveMetadata.sources,
        refreshedAt: liveMetadata.refreshedAt,
      } : { mode, sources: {}, refreshedAt: null },
    });
  });

  router.patch("/preferences", async (req, res) => {
    const body = req.body;
    if (!isObject(body)) throw new HttpError(422, "Send preferences as a JSON object.");
    const catalog = await repo.loadCatalog();
    const allowed = {
      sports: SPORTS,
      teams: selectableTeamNames(catalog),
      matches: catalog.matches.map((m) => m.id),
      players: catalog.players.map((p) => p.id),
    };
    const patch = {};
    if (body.name !== undefined && body.name !== null) {
      if (typeof body.name !== "string" || body.name.length < 1 || body.name.length > 32) {
        throw new HttpError(422, "Display name must be 1 to 32 characters.");
      }
      patch.name = body.name;
    }
    for (const [key, values] of Object.entries(allowed)) {
      const list = body[key];
      if (list === undefined || list === null) continue;
      if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) {
        throw new HttpError(422, "Invalid " + key + " list.");
      }
      if (list.some((x) => !values.includes(x))) throw new HttpError(422, "Unknown selection");
      patch[key] = [...new Set(list)];
    }
    await updatePreferences(repo, req.userId, patch);
    res.json(await getProfile(repo, req.userId));
  });

  router.post("/replay", async (req, res) => {
    const catalog = await repo.loadCatalog();
    const max = replayEvents(catalog).length;
    const step = req.body?.step;
    if (!Number.isInteger(step) || step < 0 || step > max) {
      throw new HttpError(422, `Replay step must be a whole number from 0 to ${max}.`);
    }
    await setReplay(repo, req.userId, step);
    res.json(await getProfile(repo, req.userId));
  });

  router.post("/visits/:mid", async (req, res) => {
    const catalog = await repo.loadCatalog();
    if (!catalog.matches.some((m) => m.id === req.params.mid)) throw new HttpError(404, "Unknown match");
    const profile = await getProfile(repo, req.userId);
    await repo.upsertVisit(req.userId, req.params.mid, profile.replay, new Date());
    res.json(await getProfile(repo, req.userId));
  });

  // History routes are declared before the `:mid` / POST routes they resemble.
  router.get("/recaps/history", async (req, res) => {
    res.json({ recaps: await repo.listRecaps(req.userId) });
  });

  router.get("/recaps/:mid", async (req, res) => {
    const scope = req.query.scope ?? "missed";
    if (scope !== "match" && scope !== "missed") {
      throw new HttpError(422, "Recap scope must be 'match' or 'missed'.");
    }
    const { catalog, profile, matches, events } = await load(req.userId);
    const mid = req.params.mid;
    if (!matches.some((m) => m.id === mid)) throw new HttpError(404, "Unknown match");
    const result = recapEvents(catalog, events, profile, mid, scope);
    await repo.insertRecap({
      user_id: req.userId,
      match_id: mid,
      recap_type: scope,
      time_range: { since: result.visited?.at ?? null, until: new Date().toISOString() },
      events_included: result.events.map((e) => e.id),
      replay_step: profile.replay,
      created_at: new Date(),
    });
    let aiRecap = null;
    if (config.dataMode === "live" && result.events.length) {
      const match = matches.find((m) => m.id === mid);
      aiRecap = await explainStructuredContext({
        repo, ai: config.ai, userId: req.userId,
        contextType: "match_recap", contextId: mid,
        facts: {
          match: { teams: match?.teams, competition: match?.league, score: match?.scores, status: match?.status, minute: match?.clock },
          developments: result.events,
          scope,
          limitation: "Summarize only the retrieved developments.",
        },
        call: aiCall,
      });
    }
    res.json({ events: result.events, visited: result.visited, scope, aiRecap });
  });

  router.get("/scenarios/history", async (req, res) => {
    res.json({ scenarios: await repo.listScenarioRuns(req.userId) });
  });

  router.post("/scenarios", async (req, res) => {
    const id = req.body?.scenario;
    if (typeof id !== "string" || id.length < 1 || id.length > 32) {
      throw new HttpError(422, "Choose a scenario to explore.");
    }
    const catalog = await repo.loadCatalog();
    const template = catalog.scenarios.find((s) => s.id === id);
    if (!template) throw new HttpError(422, "Unsupported scenario");
    const at = new Date();
    const result = { ...template, after: template.before + template.delta, at: at.toISOString() };
    // The hypothetical state is stored on its own; match documents are never modified.
    await repo.insertScenarioRun({
      user_id: req.userId,
      scenario_id: template.id,
      match_id: template.match,
      event_id: template.event,
      scenario_description: template.question,
      actual_state: { field: template.field, value: template.before, unit: template.unit },
      hypothetical_state: { field: template.field, value: result.after, unit: template.unit },
      calculation_assumptions: [template.limit],
      explanation: template.analysis,
      created_at: at,
    });
    res.json(result);
  });

  router.get("/sources/:kind", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    res.json(await fetchSource(repo, req.params.kind, config.providers));
  });

  router.post("/matches/:id/simulate", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    const { matches } = await load(req.userId);
    const match = matches.find((m) => m.id === req.params.id);
    if (!match) throw new HttpError(404, "Unknown match");
    if (match.sport !== "Football") {
      throw new HttpError(422, "Football match data is required for this simulation.");
    }
    const body = isObject(req.body) ? req.body : {};
    const input = {
      minute: Number(body.minute ?? (parseInt(String(match.clock).replace(/[^0-9]/g, ""), 10) || 0)),
      homeScore: Number(body.homeScore ?? (parseInt(match.scores?.[0], 10) || 0)),
      awayScore: Number(body.awayScore ?? (parseInt(match.scores?.[1], 10) || 0)),
      homeRate: Number(body.homeRate ?? 1.35),
      awayRate: Number(body.awayRate ?? 1.15),
      homeMultiplier: Number(body.homeMultiplier ?? 1),
      awayMultiplier: Number(body.awayMultiplier ?? 1),
      useFallback: body.useFallback !== false,
    };
    const seed = Number.isInteger(body.seed) ? body.seed : 2024;
    const iterations = 10000;
    const result = simulateMatch(input, iterations, seed);
    await repo.insertScenarioRun({
      user_id: req.userId,
      scenario_id: `simulation-${seed}`,
      match_id: match.id,
      event_id: null,
      scenario_description: String(body.scenario || "Match outcome simulation"),
      actual_state: { field: "match score", value: match.scores, unit: "goals" },
      hypothetical_state: result,
      calculation_assumptions: result.assumptions,
      explanation: "Experimental Monte Carlo simulation, not a guaranteed prediction.",
      created_at: new Date(),
    });
    res.json({ match: match.id, ...result, label: "Hypothetical experimental simulation" });
  });

  router.post("/matches/:id/chat", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (question.length < 3 || question.length > 500) throw new HttpError(422, "Ask a question between 3 and 500 characters.");
    const { matches, events, players } = await load(req.userId);
    const match = matches.find((m) => m.id === req.params.id);
    if (!match) throw new HttpError(404, "Unknown match");
    const facts = {
      match: { teams: match.teams, competition: match.league, score: match.scores, status: match.status, minute: match.clock, venue: match.venue },
      timeline: events.filter((e) => e.match === match.id).slice(-12),
      smartSignals: events.filter((e) => e.match === match.id).sort((a, b) => b.priority - a.priority).slice(0, 6).map((e) => ({ title: e.title, kind: e.kind, priority: e.priority, factors: e.factors })),
      players: players.filter((p) => match.teamCodes.includes(p.team.short)).slice(0, 20),
      limitations: ["Only retrieved provider facts are provided.", "No match outcome is guaranteed."],
    };
    const answer = await explainStructuredContext({
      repo, ai: config.ai, userId: req.userId,
      contextType: "match_chat", contextId: `${match.id}:${question}`,
      facts: { question, ...facts }, call: aiCall,
    });
    res.json(answer);
  });

  router.post("/insight/:eid", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    const { matches, events, players } = await load(req.userId);
    const event = events.find((e) => e.id === req.params.eid);
    if (!event) throw new HttpError(404, "Unknown event");
    const match = matches.find((m) => m.id === event.match);
    const player = players.find((p) => p.id === event.player) || null;
    res.json(
      await explainEvent({ repo, ai: config.ai, userId: req.userId, event, match, player, call: aiCall }),
    );
  });

  // ------------------------------------------------------------------
  // Additional read endpoints (useful for Postman, other clients, demos)
  // ------------------------------------------------------------------

  router.get("/ai/status", async (req, res) => {
    const provider = chooseProvider(config.ai);
    res.json({
      provider: provider || null,
      configured: provider === "gemini" ? Boolean(config.ai.geminiKey) : Boolean(provider),
      status: provider ? (provider === "gemini" ? "AI configured" : `AI configured · ${provider}`) : "Rule-based fallback",
    });
  });

  router.post("/ai/verify", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    res.json(await verifyGemini(config.ai, aiCall));
  });

  router.get("/health", async (req, res) => {
    await repo.ping();
    res.json({ status: "ok", database: "connected", mode: config.dataMode === "demo" ? "Demo" : "Live" });
  });

  router.get("/teams/:id/squad", async (req, res) => {
    const catalog = await repo.loadCatalog(config.dataMode);
    const team = catalog.teams.find((t) => t.short === req.params.id || t.providerTeamId === req.params.id);
    if (!team) throw new HttpError(404, "Unknown team");
    if (!team.providerTeamId) throw new HttpError(422, "Provider team ID unavailable");
    const result = await fetchFootballTeamSquad(repo, team.providerTeamId, config.providers);
    const normalized = [];
    for (const group of Array.isArray(result.squad) ? result.squad : []) {
      for (const entry of Array.isArray(group.players) ? group.players : []) {
        normalized.push({
          id: `football-player-${entry.id}`,
          providerPlayerId: String(entry.id),
          providerTeamId: String(team.providerTeamId),
          name: String(entry.name || "Unknown player"),
          sport: "Football",
          teamName: team.name,
          role: String(entry.position || ""),
          image: String(entry.photo || ""),
          stats: {},
          partial: false,
        });
      }
    }
    await repo.replaceLiveMatchPlayers(null, normalized);
    res.json({ team, players: normalized, source: result.source, fetchedAt: result.fetchedAt, stale: Boolean(result.stale) });
  });

  router.get("/matches", async (req, res) => {
    const { matches } = await load(req.userId);
    const { sport, status, day } = req.query;
    res.json({
      matches: matches.filter(
        (m) =>
          (!sport || m.sport === sport) &&
          (!status || m.status === status) &&
          (day === undefined || String(m.day) === String(day)),
      ),
    });
  });

  router.get("/matches/:id/details", async (req, res) => {
    const { matches } = await load(req.userId);
    const match = matches.find((m) => m.id === req.params.id);
    if (!match) throw new HttpError(404, "Unknown match");
    if (match.sport !== "Football") {
      res.json({ match, events: [], details: {}, freshness: "Provider details unavailable" });
      return;
    }
    const fixtureId = req.params.id.replace(/^football-/, "");
    const result = await fetchFootballFixtureDetails(repo, fixtureId, config.providers);
    const events = footballDetailEvents(match.id, result.details);
    const players = footballDetailPlayers(match.id, result.details);
    await repo.replaceLiveMatchEvents(match.id, events);
    await repo.replaceLiveMatchPlayers(match.id, players);
    res.json({
      match,
      events,
      details: result.details,
      source: result.source,
      fetchedAt: result.fetchedAt,
      stale: Boolean(result.stale),
    });
  });

  router.get("/matches/:id", async (req, res) => {
    const { catalog, matches, events, players } = await load(req.userId);
    const match = matches.find((m) => m.id === req.params.id);
    if (!match) throw new HttpError(404, "Unknown match");
    res.json({
      match,
      events: events.filter((e) => e.match === match.id),
      players: players.filter((p) => match.teamCodes.includes(p.team.short)),
      scenarios: catalog.scenarios.filter((s) => s.match === match.id),
    });
  });

  router.get("/signals", async (req, res) => {
    const { matches, events } = await load(req.userId);
    const { sport, level } = req.query;
    const sportOf = new Map(matches.map((m) => [m.id, m.sport]));
    const list = events
      .filter((e) => (!sport || sportOf.get(e.match) === sport) && (!level || e.level === level))
      .sort((a, b) => b.priority - a.priority);
    const count = (l) => events.filter((e) => e.level === l).length;
    res.json({
      counts: { high: count(LEVELS.high), watch: count(LEVELS.watch), routine: count(LEVELS.routine) },
      events: list,
    });
  });

  router.get("/players", async (req, res) => {
    const catalog = await repo.loadCatalog();
    const q = normaliseSearch(req.query.q);
    const { sport, team } = req.query;
    res.json({
      players: apiPlayers(catalog).filter(
        (p) =>
          (!sport || p.sport === sport) &&
          (!team || p.team.short.toLowerCase() === String(team).toLowerCase()) &&
          normaliseSearch([p.name, p.team.name, p.team.short, p.role].join(" ")).includes(q),
      ),
    });
  });

  router.get("/players/:id", async (req, res) => {
    const { events, players } = await load(req.userId);
    const player = players.find((p) => p.id === req.params.id);
    if (!player) throw new HttpError(404, "Unknown player");
    res.json({ player, events: events.filter((e) => e.player === player.id) });
  });

  router.get("/teams", async (req, res) => {
    const catalog = await repo.loadCatalog();
    const { sport } = req.query;
    res.json({ teams: catalog.teams.filter((t) => !sport || t.sport === sport) });
  });

  return router;
}
