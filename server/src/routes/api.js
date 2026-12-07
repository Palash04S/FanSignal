import { randomUUID } from "node:crypto";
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
import { hashPassword, normalizeEmail, newSessionToken, hashSessionToken, verifyPassword } from "../services/auth.js";
import { explainEvent, explainStructuredContext, chooseProvider, verifyGemini } from "../services/ai.js";
import { simulateMatch } from "../services/intelligence.js";
import {
  fetchSource,
  HttpError,
  fetchFootballTeamSquad,
  fetchCricApiPlayerInfo,
  searchCricApiPlayers,
  fetchF1RaceDetails,
  fetchF1RaceResults,
  fetchFootballPlayerProfile,
} from "../services/providers.js";
import {
  refreshLiveCatalog,
  footballDetailEvents,
  footballDetailPlayers,
  footballSquadPlayers,
  footballPlayerProfile,
  f1DetailEvents,
  normalizeF1RaceResults,
} from "../services/liveData.js";
import { fetchFootballFixtureDetails } from "../services/providers.js";
import { clearAccountCookie, rateLimit, requireAccount, setAccountCookie } from "../middleware/http.js";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

function preferenceOptions(catalog) {
  return {
    sports: SPORTS,
    teams: selectableTeamNames(catalog),
    countries: [...new Set(catalog.matches.map((match) => match.region).filter(Boolean))],
    matches: catalog.matches.map((match) => match.id),
    players: catalog.players.map((player) => player.id),
  };
}

function validatePreferencePatch(body, catalog) {
  if (!isObject(body)) throw new HttpError(422, "Send preferences as a JSON object.");
  const allowed = preferenceOptions(catalog);
  const patch = {};
  if (body.name !== undefined && body.name !== null) {
    if (typeof body.name !== "string" || body.name.trim().length < 1 || body.name.length > 32) {
      throw new HttpError(422, "Display name must be 1 to 32 characters.");
    }
    patch.name = body.name.trim();
  }
  for (const [key, values] of Object.entries(allowed)) {
    const list = body[key];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string")) {
      throw new HttpError(422, "Invalid " + key + " list.");
    }
    if (list.some((item) => !values.includes(item))) throw new HttpError(422, "Unknown selection");
    patch[key] = [...new Set(list)];
  }
  if (body.preferencesComplete !== undefined) {
    if (typeof body.preferencesComplete !== "boolean") {
      throw new HttpError(422, "Preference setup status must be a boolean.");
    }
    patch.preferencesComplete = body.preferencesComplete;
  }
  return patch;
}

function setSession(repo, req, res, userId) {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);
  return repo.createAuthSession({
    tokenHash: hashSessionToken(token),
    userId,
    expiresAt,
  }).then(() => setAccountCookie(req, res, token, SESSION_SECONDS));
}

function normaliseSearch(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ø", "o")
    .replaceAll("ı", "i");
}

function assistantFallbackText(question, match, timeline) {
  const prompt = question.toLowerCase();
  const latest = timeline[0];
  if (match.sport === "Formula 1") {
    const status = [match.status, match.clock].filter(Boolean).join(" · ");
    const latestText = latest
      ? ` Latest recorded update: ${latest.title}${latest.clock ? ` at ${latest.clock}` : ""}.`
      : " No race timeline updates are currently loaded.";
    return `${match.teams?.[0]?.name || "This race"}${status ? ` (${status})` : ""}.${latestText} Race classification is shown when provider results are available.`;
  }

  const [home, away] = match.teams || [];
  const [homeScore, awayScore] = match.scores || [];
  const scoreText = home && away && homeScore != null && awayScore != null
    ? `${home.name} ${homeScore}–${awayScore} ${away.name}`
    : "The current score is not available in the loaded match data";
  const status = [match.status, match.clock].filter(Boolean).join(" · ");
  const latestText = latest
    ? `Latest recorded event: ${latest.title}${latest.clock ? ` at ${latest.clock}` : ""}${latest.body ? ` — ${latest.body}` : ""}.`
    : "No key timeline event is currently loaded.";
  if (/predict|next goal|who will win|will .* win/.test(prompt)) {
    return `I can't predict the result. Current score: ${scoreText}.${status ? ` Match status: ${status}.` : ""} ${latestText}`;
  }
  return `Current score: ${scoreText}.${status ? ` Match status: ${status}.` : ""} ${latestText}`;
}

function recapFallbackText(match, events) {
  const developments = events.slice(-3).map((event) =>
    `${event.title}${event.clock ? ` at ${event.clock}` : ""}`,
  ).join("; ");
  if (match.sport === "Formula 1") {
    return `${match.teams?.[0]?.name || "This race"} is marked ${match.status.toLowerCase()}. Key recorded developments: ${developments}.`;
  }
  const [home, away] = match.teams || [];
  const [homeScore, awayScore] = match.scores || [];
  const score = home && away && homeScore != null && awayScore != null
    ? `${home.name} ${homeScore}–${awayScore} ${away.name}`
    : "score unavailable";
  return `Current score: ${score}. Key recorded developments: ${developments}.`;
}

export function createApiRouter({ repo, config, aiCall }) {
  const router = Router();
  const weights = config.priorityWeights;
  const liveRefreshIntervalMs = 60_000;
  let liveRefreshAt = 0;
  let cachedLiveMetadata = null;
  let liveRefreshPromise = null;

  async function getLiveMetadata() {
    if (liveRefreshPromise) return liveRefreshPromise;
    if (Date.now() - liveRefreshAt < liveRefreshIntervalMs) return cachedLiveMetadata;
    liveRefreshPromise = refreshLiveCatalog(repo, config)
      .then((metadata) => {
        cachedLiveMetadata = metadata;
        liveRefreshAt = Date.now();
        return metadata;
      })
      .finally(() => {
        liveRefreshPromise = null;
      });
    return liveRefreshPromise;
  }

  router.get("/auth/options", async (req, res) => {
    const catalog = await repo.loadCatalog(config.dataMode);
    res.json({
      ...preferenceOptions(catalog),
      playerOptions: apiPlayers(catalog).map((player) => ({
        id: player.id, name: player.name, team: player.team.name, sport: player.sport,
      })),
    });
  });

  router.get("/auth/me", async (req, res) => {
    if (!req.isAuthenticated) {
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      email: req.accountEmail,
      profile: await getProfile(repo, req.userId),
    });
  });

  router.post("/auth/signup", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    if (req.isAuthenticated) throw new HttpError(409, "You are already signed in.");
    const body = req.body;
    if (!isObject(body)) throw new HttpError(422, "Send sign-up details as a JSON object.");
    const email = normalizeEmail(body.email);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(422, "Enter a valid email address.");
    }
    if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128) {
      throw new HttpError(422, "Password must be between 8 and 128 characters.");
    }
    if (typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 32) {
      throw new HttpError(422, "Display name must be 1 to 32 characters.");
    }
    if (body.preferences !== undefined && !isObject(body.preferences)) {
      throw new HttpError(422, "Send preferences as a JSON object.");
    }
    const catalog = await repo.loadCatalog(config.dataMode);
    const preferences = validatePreferencePatch({
      ...(isObject(body.preferences) ? body.preferences : {}),
      name: body.name,
      preferencesComplete: false,
    }, catalog);
    let userId = req.guestId;
    if (await repo.findAccountByUserId(userId)) userId = randomUUID().replaceAll("-", "");
    const passwordHash = await hashPassword(body.password);
    try {
      await repo.createAccount({ userId, email, passwordHash });
    } catch (error) {
      if (error?.code === 11000) throw new HttpError(409, "An account with that email already exists.");
      throw error;
    }
    try {
      await updatePreferences(repo, userId, preferences);
      await setSession(repo, req, res, userId);
      res.status(201).json({
        authenticated: true,
        email,
        profile: await getProfile(repo, userId),
      });
    } catch (error) {
      await repo.deleteAccount(userId);
      throw error;
    }
  });

  router.post("/auth/login", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    const body = isObject(req.body) ? req.body : {};
    const email = normalizeEmail(body.email);
    const account = await repo.findAccountByEmail(email);
    const password = typeof body.password === "string" ? body.password : "";
    const valid = password.length <= 128 && await verifyPassword(password, account?.password_hash);
    if (!valid || !account) throw new HttpError(401, "Email or password is incorrect.");
    await setSession(repo, req, res, account.user_id);
    res.json({
      authenticated: true,
      email: account.email,
      profile: await getProfile(repo, account.user_id),
    });
  });

  router.post("/auth/logout", async (req, res) => {
    const token = req.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("fs_session="))
      ?.slice("fs_session=".length);
    if (token && /^[0-9a-f]{64}$/i.test(token)) {
      await repo.deleteAuthSession(hashSessionToken(token));
    }
    clearAccountCookie(req, res);
    res.json({ ok: true });
  });

  router.get("/health", async (req, res) => {
    await repo.ping();
    res.json({ status: "ok", database: "connected", mode: config.dataMode === "demo" ? "Demo" : "Live" });
  });

  router.use(requireAccount);

  /** Everything one user sees, computed from MongoDB on every request. */
  async function load(userId) {
    let liveMetadata = null;
    if (config.dataMode === "live") {
      liveMetadata = await getLiveMetadata();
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
    const catalog = await repo.loadCatalog();
    const patch = validatePreferencePatch(req.body, catalog);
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
    const eventIds = catalog.events
      .filter((event) => event.match === req.params.mid)
      .map((event) => event.id);
    await repo.upsertVisit(req.userId, req.params.mid, profile.replay, new Date(), eventIds);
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
         fallbackText: recapFallbackText(match, result.events),
         fallbackSource: "Rule-based live recap",
         source: "AI-generated live match recap",
         detailedErrors: true,
      });
    }
    res.json({ events: result.events, visited: result.visited, scope, aiRecap });
  });

  router.get("/scenarios/history", async (req, res) => {
    res.json({ scenarios: await repo.listScenarioRuns(req.userId) });
  });

  router.post("/scenarios", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    const id = req.body?.scenario;
    if (typeof id !== "string" || id.length < 1 || id.length > 32) {
      throw new HttpError(422, "Choose a scenario to explore.");
    }
    const catalog = await repo.loadCatalog();
    const template = catalog.scenarios.find((s) => s.id === id);
    if (!template) throw new HttpError(422, "Unsupported scenario");
    const at = new Date();
    const match = catalog.matches.find((m) => m.id === template.match);
    const event = catalog.events.find((e) => e.id === template.event);
    const result = { ...template, after: template.before + template.delta, at: at.toISOString() };
    const analysis = await explainStructuredContext({
      repo, ai: config.ai, userId: req.userId,
      contextType: "scenario", contextId: template.id,
      call: aiCall,
      facts: {
        question: template.question,
        match: match ? {
          sport: match.sport, competition: match.league,
          factualSource: match.isDemo || config.dataMode === "demo"
            ? "fictional demo data"
            : match.dataSource || "provider-backed match data",
          participants: match.teams.map((team) => team.name),
          score: match.scores, status: match.status, clock: match.clock,
        } : null,
        event: event ? { clock: event.clock, title: event.title, description: event.body } : null,
        actualState: { field: template.field, value: template.before, unit: template.unit },
        hypotheticalState: { field: template.field, value: result.after, unit: template.unit },
        assumptions: [template.limit],
        limitation: "This is a hypothetical scenario, not a prediction of the match result.",
      },
      fallbackText: template.analysis,
      fallbackSource: "Rule-based scenario analysis",
      source: "AI-generated scenario analysis · factual match context",
    });
    result.analysis = analysis.text;
    result.analysisSource = analysis.source;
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
      explanation: analysis.text,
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
    const analysis = await explainStructuredContext({
      repo, ai: config.ai, userId: req.userId,
      contextType: "match_simulation", contextId: `${match.id}:${seed}:${JSON.stringify(input)}`,
      call: aiCall,
      facts: {
        match: {
          competition: match.league,
          factualSource: match.isDemo || config.dataMode === "demo"
            ? "fictional demo data"
            : match.dataSource || "provider-backed match data",
          participants: match.teams.map((team) => team.name),
          score: match.scores, status: match.status, clock: match.clock,
        },
        scenario: String(body.scenario || "Match outcome simulation"),
        inputs: {
          minute: input.minute, homeScore: input.homeScore, awayScore: input.awayScore,
          homeScoringRate: input.homeRate, awayScoringRate: input.awayRate,
          homeMultiplier: input.homeMultiplier, awayMultiplier: input.awayMultiplier,
        },
        simulation: result,
        limitation: "Probabilities are experimental model estimates, not guaranteed match outcomes.",
      },
      fallbackText: "This is an experimental simulation based on estimated scoring rates; its probabilities are not guaranteed outcomes.",
      fallbackSource: "Rule-based simulation analysis",
      source: "AI-generated simulation analysis · factual match context",
    });
    await repo.insertScenarioRun({
      user_id: req.userId,
      scenario_id: `simulation-${seed}`,
      match_id: match.id,
      event_id: null,
      scenario_description: String(body.scenario || "Match outcome simulation"),
      actual_state: { field: "match score", value: match.scores, unit: "goals" },
      hypothetical_state: result,
      calculation_assumptions: result.assumptions,
      explanation: analysis.text,
      created_at: new Date(),
    });
    res.json({
      match: match.id, ...result,
      analysis: analysis.text, analysisSource: analysis.source,
      label: "Hypothetical experimental simulation",
    });
  });

  router.post("/matches/:id/chat", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (question.length < 3 || question.length > 500) throw new HttpError(422, "Ask a question between 3 and 500 characters.");
    const { matches, events, players } = await load(req.userId);
    const match = matches.find((m) => m.id === req.params.id);
    if (!match) throw new HttpError(404, "Unknown match");
    const matchEvents = events
      .filter((e) => e.match === match.id)
      .sort((a, b) => (a.offset ?? Number.POSITIVE_INFINITY) - (b.offset ?? Number.POSITIVE_INFINITY));
    const facts = {
      match: { teams: match.teams, competition: match.league, score: match.scores, status: match.status, minute: match.clock, venue: match.venue },
      timeline: matchEvents.slice(0, 12),
      smartSignals: matchEvents.slice().sort((a, b) => b.priority - a.priority).slice(0, 6).map((e) => ({ title: e.title, kind: e.kind, priority: e.priority, factors: e.factors })),
      players: players.filter((p) => match.teamCodes.includes(p.team.short)).slice(0, 20).map((player) => ({
        name: player.name,
        role: player.role,
        team: player.team.name,
        statistics: player.stats,
        recentForm: player.form,
      })),
      limitations: ["Only retrieved provider facts are provided.", "No match outcome is guaranteed."],
    };
    const answer = await explainStructuredContext({
      repo, ai: config.ai, userId: req.userId,
      contextType: "match_chat", contextId: `${match.id}:${question}`,
      facts: { question, ...facts }, call: aiCall,
      systemPrompt:
        "You are a match assistant for a sports fan app. Answer the user's match-specific question directly in two to four concise sentences. " +
        "Use only the supplied JSON facts; do not invent players, statistics, tactics, events or context. " +
        "If the facts do not contain the answer, say what information is missing. Do not claim hypothetical outcomes are certain.",
      fallbackText: assistantFallbackText(question, match, facts.timeline),
      fallbackSource: "AI unavailable · rule-based fallback",
      source: "AI match assistant · retrieved match context",
      minLength: 3,
      detailedErrors: true,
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
      await explainEvent({
        repo, ai: config.ai, userId: req.userId, event, match, player, call: aiCall, dataMode: config.dataMode,
      }),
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

  router.get("/teams/:id/squad", async (req, res) => {
    const catalog = await repo.loadCatalog(config.dataMode);
    const team = catalog.teams.find((t) => t.providerTeamId === req.params.id)
      || catalog.teams.find((t) => t.short === req.params.id);
    if (!team) throw new HttpError(404, "Unknown team");
    if (team.sport !== "Football") throw new HttpError(422, "Live player squads are not available for this sport");
    if (!team.providerTeamId) throw new HttpError(422, "Provider team ID unavailable");
    const result = await fetchFootballTeamSquad(repo, team.providerTeamId, config.providers);
    const normalized = footballSquadPlayers(team, result.squad);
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
    const { matches, events: currentEvents } = await load(req.userId);
    const match = matches.find((m) => m.id === req.params.id);
    if (!match) throw new HttpError(404, "Unknown match");
    if (match.sport === "Formula 1") {
      const raceId = match.id.replace(/^f1-\d{4}-/, "");
      const [detailsOutcome, resultsOutcome] = await Promise.allSettled([
        fetchF1RaceDetails(repo, match, config.providers),
        fetchF1RaceResults(repo, raceId, config.providers),
      ]);
      const detailsResult = detailsOutcome.status === "fulfilled" ? detailsOutcome.value : null;
      const resultsResult = resultsOutcome.status === "fulfilled" ? resultsOutcome.value : null;
      const events = detailsResult
        ? f1DetailEvents(match.id, detailsResult.details)
        : currentEvents.filter((event) => event.match === match.id);
      if (detailsResult) await repo.replaceLiveMatchEvents(match.id, events, detailsResult.source);
      const providerError = (outcome) => {
        if (outcome.status !== "rejected") return null;
        const error = outcome.reason;
        return error instanceof HttpError ? error.detail : String(error?.message || "Provider request failed.");
      };
      res.json({
        match,
        events,
        details: detailsResult?.details || {},
        source: detailsResult?.source || null,
        fetchedAt: detailsResult?.fetchedAt || null,
        stale: Boolean(detailsResult?.stale),
        detailsError: providerError(detailsOutcome),
        raceResults: normalizeF1RaceResults(resultsResult?.items),
        raceResultsSource: resultsResult?.source || null,
        raceResultsFetchedAt: resultsResult?.fetchedAt || null,
        raceResultsError: providerError(resultsOutcome),
      });
      return;
    }
    if (match.sport !== "Football") {
      res.json({ match, events: [], details: {}, freshness: "Provider details unavailable" });
      return;
    }
    const fixtureId = req.params.id.replace(/^football-/, "");
    const result = await fetchFootballFixtureDetails(repo, fixtureId, config.providers);
    const events = footballDetailEvents(match.id, result.details);
    const players = footballDetailPlayers(match.id, result.details);
    const coveredTeamIds = new Set(players.map((player) => player.providerTeamId).filter(Boolean));
    const missingTeams = match.teams.filter((team) =>
      team.providerTeamId && !coveredTeamIds.has(team.providerTeamId),
    );
    const squadOutcomes = await Promise.allSettled(missingTeams.map((team) =>
      fetchFootballTeamSquad(repo, team.providerTeamId, config.providers),
    ));
    let playerError = null;
    for (const [index, outcome] of squadOutcomes.entries()) {
      if (outcome.status === "fulfilled") {
        players.push(...footballSquadPlayers(missingTeams[index], outcome.value.squad));
      } else {
        const error = outcome.reason;
        if (!(error instanceof HttpError)) throw error;
        playerError = [playerError, error.detail].filter(Boolean).join(" ");
      }
    }
    if (!players.length && !playerError) {
      playerError = "No player lineup or squad is available from the current provider feed.";
    }
    await repo.replaceLiveMatchEvents(match.id, events);
    await repo.replaceLiveMatchPlayers(match.id, players);
    res.json({
      match,
      events,
      details: result.details,
      source: result.source,
      fetchedAt: result.fetchedAt,
      stale: Boolean(result.stale),
      detailsError: Object.values(result.errors || {}).filter(Boolean).join(" ") || null,
      playerError,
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
    const catalog = await repo.loadCatalog(config.dataMode);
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

  router.get("/players/search", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    if (config.dataMode !== "live") throw new HttpError(409, "Provider player search is available in Live mode only.");
    const result = await searchCricApiPlayers(repo, req.query.q, config.providers);
    res.json({
      players: result.items
        .filter((player) => player?.id && player?.name)
        .map((player) => ({
          id: `cricket-player-${player.id}`,
          providerPlayerId: String(player.id),
          name: String(player.name),
          sport: "Cricket",
          team: {
            name: "Team not supplied by the free player feed",
            short: "N/A",
            image: "",
            colour: "#7CFF4F",
            sport: "Cricket",
          },
          country: typeof player.country === "string" ? player.country : null,
          teamKnown: false,
          role: "Cricket player",
          stats: {},
          form: [],
          image: null,
          partial: true,
        })),
      source: result.source,
      fetchedAt: result.fetchedAt,
      stale: Boolean(result.stale),
    });
  });

  router.get("/players/cricket/:id", rateLimit(config.rateLimitPerMinute), async (req, res) => {
    if (config.dataMode !== "live") throw new HttpError(409, "Provider player profiles are available in Live mode only.");
    const result = await fetchCricApiPlayerInfo(repo, req.params.id, config.providers);
    const raw = result.player;
    const stats = Object.fromEntries(
      Object.entries({
        "Date of birth": raw.dateOfBirth,
        "Batting style": raw.battingStyle,
        "Bowling style": raw.bowlingStyle,
        "Place of birth": raw.placeOfBirth,
        Country: raw.country,
      }).filter(([, value]) => value !== null && value !== undefined && value !== ""),
    );
    res.json({
      player: {
        id: `cricket-player-${raw.id || req.params.id}`,
        providerPlayerId: String(raw.id || req.params.id),
        name: String(raw.name || "Unknown player"),
        sport: "Cricket",
        team: {
          name: "Team not supplied by the free player feed",
          short: "N/A",
          image: "",
          colour: "#7CFF4F",
          sport: "Cricket",
        },
        country: typeof raw.country === "string" ? raw.country : null,
        teamKnown: false,
        role: String(raw.role || "Cricket player"),
        stats,
        form: [],
        image: null,
        partial: true,
      },
      source: result.source,
      fetchedAt: result.fetchedAt,
      stale: Boolean(result.stale),
    });
  });

  router.get("/players/:id", async (req, res) => {
    const catalog = await repo.loadCatalog(config.dataMode);
    const profile = await getProfile(repo, req.userId);
    const { events } = snapshot(catalog, profile, weights);
    const players = apiPlayers(catalog);
    const player = players.find((p) => p.id === req.params.id);
    if (!player) throw new HttpError(404, "Unknown player");
    let detailedPlayer = player;
    let profileError = null;
    let source = null;
    let fetchedAt = null;
    let stale = false;
    if (config.dataMode === "live" && player.sport === "Football" && player.team.providerTeamId) {
      try {
        const result = await fetchFootballPlayerProfile(repo, player.id.replace(/^football-player-/, ""), config.providers);
        detailedPlayer = footballPlayerProfile(player, result.items) || player;
        source = result.source;
        fetchedAt = result.fetchedAt || null;
        stale = Boolean(result.stale);
        if (detailedPlayer === player) profileError = "API-Football returned no usable profile for this player.";
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        profileError = error.detail;
      }
    }
    res.json({
      player: detailedPlayer,
      events: events.filter((e) => e.player === player.id),
      profileError,
      source,
      fetchedAt,
      stale,
    });
  });

  router.get("/teams", async (req, res) => {
    const catalog = await repo.loadCatalog(config.dataMode);
    const { sport } = req.query;
    res.json({ teams: catalog.teams.filter((t) => !sport || t.sport === sport) });
  });

  return router;
}
