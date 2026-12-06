// End-to-end API tests. By default they use an in-memory test repository.
// Set MONGODB_URI_TEST to run the same suite against a real MongoDB
// (a database named fansignal_test is dropped and re-created).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { seedDatabase } from "../src/seed/seed.js";
import { snapshot } from "../src/services/snapshot.js";
import {
  DEFAULT_GEMINI_MODEL,
  chooseProvider,
  explainStructuredContext,
  resolveGeminiModel,
} from "../src/services/ai.js";
import { MemoryRepository } from "./helpers/memoryRepository.js";

test("retired Gemini model settings are upgraded to a supported default", () => {
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.8-flash");
  assert.equal(resolveGeminiModel("gemini-2.0-flash"), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel("gemini-2.0-flash-001"), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel("gemini-3.8-pro"), "gemini-3.8-pro");
});

test("available Gemini key is used when the preferred provider key is missing", () => {
  assert.equal(chooseProvider({
    provider: "openai", openaiKey: "", geminiKey: "test-key",
  }), "gemini");
});

test("snapshots omit stale events whose matches are no longer present", () => {
  const event = (id, match, replayStep = 0) => ({
    id, match, clock: "1", offset: 0, title: id, body: "", why: "",
    kind: "Goal", player: null, severity: 80, impact: 80, replayStep,
  });
  const result = snapshot({
    matches: [{
      id: "current-match", sport: "Cricket", league: "Test", region: "India",
      teams: [], teamCodes: [], scores: [], status: "Live", clock: "1",
      venue: "", day: 0,
    }],
    events: [
      event("current-event", "current-match"),
      event("stale-event", "removed-match"),
      event("stale-replay-event", "removed-match", 1),
    ],
    teams: [],
  }, {
    replay: 1, sports: [], teams: [], countries: [], matches: [], players: [],
  }, {
    severity: 0.35, impact: 0.3, relevance: 0.2, recency: 0.15,
  });

  assert.deepEqual(result.events.map((item) => item.id), ["current-event"]);
});

test("Gemini discovers and retries a key-available model after a model 404", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  let retryGenerationConfig;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.endsWith("/v1beta/models?pageSize=1000")) {
      return new Response(JSON.stringify({
        models: [{ name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/models/unavailable-model:generateContent")) {
      return new Response("{}", { status: 404 });
    }
    if (url.includes("/models/gemini-3.8-flash:generateContent")) {
      retryGenerationConfig = JSON.parse(init.body).generationConfig;
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Arsenal are ahead in this fixture." }] } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Unexpected Gemini test request");
  };
  const ai = {
    provider: "gemini", geminiKey: "test-key", geminiModel: "unavailable-model", timeoutMs: 1000,
  };
  try {
    const answer = await explainStructuredContext({
      repo: {
        findCachedAi: async () => null,
        insertAiInteraction: async () => {},
      },
      ai,
      userId: "test-user",
      contextType: "match_chat",
      contextId: "test-match",
      facts: { question: "Who is ahead?" },
      minLength: 3,
    });
    assert.equal(answer.text, "Arsenal are ahead in this fixture.");
    assert.equal(ai.geminiModel, "gemini-3.8-flash");
    assert.equal(retryGenerationConfig.thinkingConfig.thinkingLevel, "low");
    assert.equal("temperature" in retryGenerationConfig, false);
    assert.equal(requestedUrls.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const config = {
  trustProxy: false,
  webDist: "",
  dataMode: "demo",
  priorityWeights: { severity: 0.35, impact: 0.3, relevance: 0.2, recency: 0.15 },
  ai: { provider: "", openaiKey: "", geminiKey: "", openaiModel: "m", geminiModel: "g", timeoutMs: 1000 },
  providers: { apiFootballKey: "", sportmonksToken: "", cacheSeconds: 300, timeoutMs: 1000 },
  rateLimitPerMinute: 1000,
};

let repo, server, base;
const servers = [];
let clientNumber = 0;

async function startApp(options = {}) {
  const s = createApp({ repo, config: { ...config, ...options.config }, aiCall: options.aiCall });
  const srv = await new Promise((resolve) => {
    const x = s.listen(0, "127.0.0.1", () => resolve(x));
  });
  servers.push(srv);
  return "http://127.0.0.1:" + srv.address().port;
}

/** A browser-like client that keeps its guest cookie. */
function client(url = base, autoSignup = true) {
  const cookies = new Map();
  let signedUp = false;
  const rawCall = async (path, method = "GET", body) => {
    const r = await fetch(url + "/api/" + path, {
      method,
      headers: {
        ...(cookies.size ? { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const set = typeof r.headers.getSetCookie === "function"
      ? r.headers.getSetCookie().join(", ")
      : r.headers.get("set-cookie") || "";
    for (const name of ["fs_guest", "fs_session"]) {
      const match = set.match(new RegExp("(?:^|[,; ]\\s*)" + name + "=([^;,]*)"));
      if (match) cookies.set(name, match[1]);
    }
    return { status: r.status, headers: r.headers, json: await r.json() };
  };
  const call = async (path, method = "GET", body) => {
    if (autoSignup && !signedUp) {
      signedUp = true;
      const id = ++clientNumber;
      const result = await rawCall("auth/signup", "POST", {
        email: `test-${id}@example.test`,
        name: "Test User",
        password: "test-password-123",
        preferences: {},
      });
      if (result.status !== 201) throw new Error(result.json.detail || "Test sign-up failed");
    }
    return rawCall(path, method, body);
  };
  return {
    get: (p) => call(p),
    post: (p, b) => call(p, "POST", b),
    patch: (p, b) => call(p, "PATCH", b),
    raw: call,
  };
}

before(async () => {
  if (process.env.MONGODB_URI_TEST) {
    const { MongoRepository } = await import("../src/db/mongoRepository.js");
    repo = new MongoRepository(process.env.MONGODB_URI_TEST, "fansignal_test");
    await repo.connect();
    await repo.db.dropDatabase();
    await repo.ensureIndexes();
  } else {
    repo = new MemoryRepository();
  }
  await seedDatabase(repo);
  base = await startApp();
  server = servers[0];
});

after(async () => {
  for (const s of servers) s.close();
  await repo.close();
});

test("guest cookie is HttpOnly and API responses are not cached", async () => {
  const r = await fetch(base + "/api/auth/me");
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /^fs_guest=[0-9a-f]{32};/);
  assert.match(cookie, /HttpOnly/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal((await r.json()).authenticated, false);
  const dashboard = await fetch(base + "/api/dashboard", { headers: { cookie: cookie.split(";")[0] } });
  assert.equal(dashboard.status, 401);
});

test("accounts persist preferences across sign-in and protect personalized endpoints", async () => {
  const c = client(base, false);
  const options = await c.get("auth/options");
  assert.ok(options.json.sports.includes("Football"));
  assert.ok(options.json.countries.includes("England"));
  assert.ok(options.json.playerOptions.some((player) => player.id === "saka"));

  const signup = await c.post("auth/signup", {
    email: "Supporter@Example.test",
    name: "Match Fan",
    password: "secure-password-123",
    preferences: {
      sports: ["Football"],
      teams: ["Arsenal"],
      players: ["saka"],
      countries: ["England"],
    },
  });
  assert.equal(signup.status, 201);
  assert.equal(signup.json.profile.name, "Match Fan");
  assert.deepEqual(signup.json.profile.countries, ["England"]);
  assert.equal(signup.json.profile.preferencesComplete, false);
  assert.match(signup.headers.get("set-cookie") || "", /fs_session=/);
  const savedAccount = await repo.findAccountByEmail("supporter@example.test");
  assert.match(savedAccount.password_hash, /^scrypt\$/);
  assert.notEqual(savedAccount.password_hash, "secure-password-123");
  assert.equal("password_hash" in signup.json, false);

  const duplicate = await client(base, false).post("auth/signup", {
    email: "supporter@example.test", name: "Other", password: "secure-password-123",
  });
  assert.equal(duplicate.status, 409);

  assert.equal((await c.get("dashboard")).json.profile.teams[0], "Arsenal");
  assert.equal((await c.post("auth/logout", {})).status, 200);
  assert.equal((await c.get("dashboard")).status, 401);

  const login = client(base, false);
  assert.equal((await login.post("auth/login", {
    email: "supporter@example.test", password: "wrong-password",
  })).status, 401);
  const signedIn = await login.post("auth/login", {
    email: "SUPPORTER@example.test", password: "secure-password-123",
  });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.json.profile.name, "Match Fan");
  assert.deepEqual(signedIn.json.profile.players, ["saka"]);
  assert.deepEqual(signedIn.json.profile.countries, ["England"]);

  const allMatches = (await login.get("dashboard")).json.matches.map((match) => match.id);
  const skipped = await login.patch("preferences", {
    sports: [], teams: [], players: [], countries: [], preferencesComplete: true,
  });
  assert.equal(skipped.status, 200);
  assert.equal(skipped.json.preferencesComplete, true);
  assert.deepEqual(skipped.json.sports, []);
  assert.deepEqual(skipped.json.teams, []);
  assert.deepEqual(skipped.json.players, []);
  assert.deepEqual(skipped.json.countries, []);
  const afterSkip = (await login.get("dashboard")).json.matches.map((match) => match.id);
  assert.deepEqual(new Set(afterSkip), new Set(allMatches), "skipping favourites keeps every match available");

  await login.post("auth/logout", {});
  const secondSignup = await login.post("auth/signup", {
    email: "second-account@example.test",
    name: "Second Account",
    password: "another-password-123",
  });
  assert.equal(secondSignup.status, 201, "a browser's persistent guest cookie must not block a later signup");
  const firstAccount = await repo.findAccountByEmail("supporter@example.test");
  const secondAccount = await repo.findAccountByEmail("second-account@example.test");
  assert.notEqual(firstAccount.user_id, secondAccount.user_id);
});

test("every team has linked profiles and fixtures", async () => {
  const data = (await client().get("dashboard")).json;
  const teams = new Map(data.teams.map((t) => [t.short, t]));
  const players = data.players;
  assert.equal(teams.size, data.teams.length);
  assert.equal(new Set(players.map((p) => p.id)).size, players.length);
  assert.deepEqual(new Set(teams.keys()), new Set(players.map((p) => p.team.short)));
  assert.deepEqual(new Set(teams.keys()), new Set(data.matches.flatMap((m) => m.teamCodes)));
  for (const p of players) {
    assert.equal(p.sport, teams.get(p.team.short).sport);
    assert.equal(p.form.length, 5);
  }
  for (const sport of ["Football", "Cricket", "Formula 1"]) {
    const shapes = new Set(players.filter((p) => p.sport === sport).map((p) => Object.keys(p.stats).join("|")));
    assert.equal(shapes.size, 1);
  }
  for (const e of data.events) {
    if (!e.player) continue;
    const p = players.find((x) => x.id === e.player);
    const m = data.matches.find((x) => x.id === e.match);
    assert.ok(m.teamCodes.includes(p.team.short), e.id);
  }
  assert.equal(data.replayMax, 3);
  assert.equal(data.mode, "Demo");
  assert.equal(data.teams.length, 36);
  assert.equal(data.players.length, 82);
});

test("not every event is high priority, and events are ordered newest first", async () => {
  const { events } = (await client().get("dashboard")).json;
  const levels = new Set(events.map((e) => e.level));
  assert.ok(levels.has("High priority") && levels.has("Worth watching") && levels.has("Routine"));
  for (let i = 1; i < events.length; i++) assert.ok(events[i - 1].offset <= events[i].offset);
  const goal = events.find((e) => e.id === "saka-goal");
  // 0.35*96 + 0.30*96 + 0.20*65 + 0.15*(100-4) = 89.8
  assert.equal(goal.priority, 90);
});

test("constructor and legacy driver favourites", async () => {
  const c = client();
  for (const name of ["Ferrari", "Max Verstappen"]) {
    assert.equal((await c.patch("preferences", { teams: [name] })).status, 200);
  }
  assert.deepEqual((await c.get("dashboard")).json.profile.teams, ["Max Verstappen"]);
});

test("all scenarios preserve the original state and are stored separately", async () => {
  const c = client();
  const start = (await c.get("dashboard")).json;
  for (const s of start.scenarios) {
    const r = await c.post("scenarios", { scenario: s.id });
    assert.equal(r.status, 200);
    assert.equal(r.json.after, s.before + s.delta);
    assert.equal(r.json.question, s.question);
    assert.equal(r.json.analysis, s.analysis);
    assert.equal(r.json.analysisSource, "Rule-based scenario analysis");
  }
  assert.deepEqual((await c.get("dashboard")).json.matches, start.matches);
  const bad = await c.post("scenarios", { scenario: "unknown" });
  assert.equal(bad.status, 422);
  assert.equal(bad.json.detail, "Unsupported scenario");
  const history = (await c.get("scenarios/history")).json.scenarios;
  assert.equal(history.length, start.scenarios.length);
  const run = history.find((h) => h.scenario_id === "goal");
  assert.deepEqual(run.actual_state, { field: "Arsenal goals", value: 2, unit: "goals" });
  assert.deepEqual(run.hypothetical_state, { field: "Arsenal goals", value: 1, unit: "goals" });
});

test("recap only shows new events and reset starts fresh", async () => {
  const c = client();
  await c.post("visits/ars-che");
  assert.deepEqual((await c.get("recaps/ars-che")).json.events, []);
  await c.post("replay", { step: 1 });
  await c.post("replay", { step: 1 });
  const events = (await c.get("recaps/ars-che")).json.events;
  assert.deepEqual(events.map((e) => e.id), ["saka-cross"]);
  await c.post("replay", { step: 0 });
  assert.equal((await c.get("recaps/ars-che")).json.visited, null);
  const whole = (await c.get("recaps/ars-che?scope=match")).json;
  assert.equal(whole.scope, "match");
  assert.deepEqual(whole.events.map((e) => e.id), ["saka-opening", "palmer-goal", "saka-goal"]);
  assert.ok((await c.get("recaps/history")).json.recaps.length >= 4);
});

test("replay updates the scorecard, clocks and event offsets", async () => {
  const c = client();
  const start = (await c.get("dashboard")).json;
  await c.post("replay", { step: 3 });
  const d = (await c.get("dashboard")).json;
  const m = (id) => d.matches.find((x) => x.id === id);
  assert.equal(m("ars-che").clock, "76′");
  assert.deepEqual(m("mi-csk").scores, ["152/4", "172/6"]);
  assert.equal(m("mi-csk").clock, "16.3 ov");
  assert.equal(m("abu-gp").clock, "Lap 43/58");
  assert.deepEqual(d.events.slice(0, 3).map((e) => [e.id, e.offset]), [
    ["nor-lap", 0],
    ["chase-four", 2],
    ["saka-cross", 4],
  ]);
  const goal = (list) => list.find((e) => e.id === "saka-goal").offset;
  assert.equal(goal(d.events), goal(start.events) + 6);
  assert.equal(d.profile.replay, 3);
  assert.equal((await c.post("replay", { step: 4 })).status, 422);
  assert.equal((await c.post("replay", { step: "1" })).status, 422);
});

test("guest preferences are persistent and isolated", async () => {
  const c = client();
  const start = (await c.get("dashboard")).json;
  const r = await c.patch("preferences", { teams: ["Arsenal"], matches: ["ars-che"] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.matches, ["ars-che"]);
  const current = (await c.get("dashboard")).json;
  assert.deepEqual(current.profile.teams, ["Arsenal"]);
  assert.ok(current.events[0].priority > start.events[0].priority);
  assert.deepEqual((await client().get("dashboard")).json.profile.teams, []);
});

test("followed matches and favourite players keep their order and can be removed", async () => {
  const c = client();
  await c.patch("preferences", { matches: ["mi-csk", "ars-che"], players: ["saka", "kohli"] });
  await c.patch("preferences", { matches: ["mi-csk", "ars-che", "abu-gp"] });
  let p = (await c.get("dashboard")).json.profile;
  assert.deepEqual(p.matches, ["mi-csk", "ars-che", "abu-gp"]);
  assert.deepEqual(p.players, ["saka", "kohli"]);
  await c.patch("preferences", { matches: ["abu-gp"], players: [], name: "Asmi", sports: ["Cricket"] });
  p = (await c.get("dashboard")).json.profile;
  assert.deepEqual(p.matches, ["abu-gp"]);
  assert.deepEqual(p.players, []);
  assert.equal(p.name, "Asmi");
  assert.deepEqual(p.sports, ["Cricket"]);
});

test("invalid input returns 4xx with a readable detail", async () => {
  const c = client();
  const unknown = await c.patch("preferences", { matches: ["nope"] });
  assert.equal(unknown.status, 422);
  assert.equal(unknown.json.detail, "Unknown selection");
  assert.equal((await c.patch("preferences", { name: "" })).status, 422);
  assert.equal((await c.patch("preferences", { name: "x".repeat(33) })).status, 422);
  assert.equal((await c.patch("preferences", { sports: "Cricket" })).status, 422);
  assert.equal((await c.patch("preferences", { countries: ["Atlantis"] })).status, 422);
  assert.equal((await c.raw("preferences", "PATCH", "{not json")).status, 422);
  assert.equal((await c.post("visits/nope")).status, 404);
  assert.equal((await c.get("recaps/ars-che?scope=everything")).status, 422);
  assert.equal((await c.get("recaps/nope")).status, 404);
  assert.equal((await c.post("insight/nope")).status, 404);
  assert.equal((await c.get("no-such-endpoint")).status, 404);
  assert.equal((await c.get("sources/basketball")).status, 404);
});

test("providers without keys explain what is missing", async () => {
  const c = client();
  const football = await c.get("sources/football");
  assert.equal(football.status, 409);
  assert.match(football.json.detail, /API-Football key/);
  const cricket = await c.get("sources/cricket");
  assert.equal(cricket.status, 409);
  assert.match(cricket.json.detail, /Sportmonks token/);
});

test("insight falls back to the labelled rule-based text without an AI key", async () => {
  const r = await client().post("insight/saka-goal");
  assert.equal(r.status, 200);
  assert.equal(r.json.source, "Rule-based insight · factual event unavailable");
  assert.match(r.json.text, /Chelsea now need a goal/);
});

test("AI insight is grounded, validated and cached", async () => {
  let calls = 0;
  let reply = "Saka's goal restores Arsenal's lead in the 72′ minute. Chelsea must now chase the game.";
  const url = await startApp({
    config: { ai: { ...config.ai, openaiKey: "test-key" } },
    aiCall: async (ai, facts) => {
      calls++;
      assert.match(facts, /"title":"Saka puts Arsenal ahead"/);
      return reply;
    },
  });
  const c = client(url);
  const first = await c.post("insight/saka-goal");
  assert.equal(first.json.source, "AI-generated analysis · factual match context");
  assert.equal(first.json.text, reply);
  await c.post("insight/saka-goal");
  assert.equal(calls, 1, "second request is served from ai_interactions");

  reply = "Arsenal now have a 64% chance of winning after this goal.";
  const ungrounded = await c.post("insight/palmer-goal");
  assert.equal(ungrounded.json.source, "Rule-based insight · factual event unavailable");
});

test("Gemini explains Smart Signals and What If results without changing calculations", async () => {
  const calls = [];
  const reply = "The event changes the pressure between the sides, but the hypothetical score remains separate from the real match.";
  const url = await startApp({
    config: {
      ai: { ...config.ai, provider: "gemini", geminiKey: "test-gemini-key" },
    },
    aiCall: async (ai, facts, provider, systemPrompt) => {
      calls.push({ facts, systemPrompt, provider, key: ai.geminiKey });
      return reply;
    },
  });
  const c = client(url);

  const signal = await c.post("insight/saka-goal");
  assert.equal(signal.status, 200);
  assert.equal(signal.json.text, reply);
  assert.equal(signal.json.source, "AI-generated analysis · factual match context");
  assert.match(calls[0].facts, /"title":"Saka puts Arsenal ahead"/);
  assert.match(calls[0].facts, /fictional demo data/);
  assert.equal(calls[0].provider, "gemini");
  assert.equal(calls[0].key, "test-gemini-key");

  const scenario = await c.post("scenarios", { scenario: "goal" });
  assert.equal(scenario.status, 200);
  assert.equal(scenario.json.after, 1);
  assert.equal(scenario.json.analysis, reply);
  assert.equal(scenario.json.analysisSource, "AI-generated scenario analysis · factual match context");
  assert.match(calls[1].facts, /"hypotheticalState"/);
  assert.match(calls[1].facts, /fictional demo data/);
  assert.match(calls[1].systemPrompt, /directly answer the user's scenario or question/);
  await c.post("scenarios", { scenario: "goal" });
  assert.equal(calls.length, 2, "repeat What If analysis is served from cache");

  const simulation = await c.post("matches/ars-che/simulate", {
    minute: 70, homeScore: 2, awayScore: 1, scenario: "home-scores-next",
  });
  assert.equal(simulation.status, 200);
  assert.equal(simulation.json.iterations, 10000);
  assert.equal(simulation.json.analysis, reply);
  assert.equal(simulation.json.analysisSource, "AI-generated simulation analysis · factual match context");
  assert.equal(calls.length, 3);
  assert.match(calls[2].facts, /"simulation"/);
});

test("Match Assistant answers with Gemini using player and match facts", async () => {
  const calls = [];
  const url = await startApp({
    config: {
      ai: { ...config.ai, provider: "gemini", geminiKey: "test-gemini-key" },
    },
    aiCall: async (ai, facts, provider, systemPrompt) => {
      calls.push({ ai, facts, provider, systemPrompt });
      return "Yes.";
    },
  });
  const answer = await client(url).post("matches/ars-che/chat", {
    question: "Is Arsenal leading?",
  });
  assert.equal(answer.status, 200);
  assert.equal(answer.json.text, "Yes.");
  assert.equal(answer.json.source, "AI match assistant · retrieved match context");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].provider, "gemini");
  assert.equal(calls[0].ai.geminiKey, "test-gemini-key");
  assert.match(calls[0].facts, /"question":"Is Arsenal leading\?"/);
  assert.match(calls[0].facts, /"score"/);
  assert.match(calls[0].facts, /"statistics"/);
  assert.match(calls[0].facts, /Bukayo Saka/);
  assert.match(calls[0].systemPrompt, /directly in two to four concise sentences/);
});

test("Match Assistant shows an actionable provider error instead of a generic fallback", async () => {
  const url = await startApp({
    config: {
      ai: { ...config.ai, provider: "gemini", geminiKey: "test-gemini-key" },
    },
    aiCall: async () => { throw new Error("Gemini HTTP 403"); },
  });
  const answer = await client(url).post("matches/ars-che/chat", {
    question: "How is the match going?",
  });
  assert.equal(answer.status, 200);
  assert.match(answer.json.text, /Gemini rejected its API credentials/);
  assert.equal(answer.json.source, "AI unavailable · rule-based fallback");
});

test("smart signal and simulation calculations are deterministic", async () => {
  const intelligence = await import("../src/services/intelligence.js");
  const { apiPlayers } = await import("../src/services/snapshot.js");
  const livePlayer = apiPlayers({
    teams: [{ name: "Arsenal", short: "ARS", image: "", colour: "#000", sport: "Football", competition: "PL" }],
    players: [{
      id: "football-player-7", name: "Example Player", sport: "Football", teamCode: "ARS",
      role: "Winger", stats: { goals: null, assists: 1 }, form: [], partial: true,
    }],
  })[0];
  assert.deepEqual(livePlayer.stats, { assists: 1 }, "unavailable provider stats should not render as blank values");

  const match = { id: "football-1", sport: "Football", teams: [{ name: "Arsenal" }], teamCodes: ["F1-H"] };
  const profile = { sports: ["Football"], teams: ["Arsenal"], matches: ["football-1"], players: [] };
  const teamsByCode = new Map([["F1-H", { name: "Arsenal" }]]);
  const event = { kind: "Goal", providerPayload: { minute: 82 }, offset: 3 };
  const scored = intelligence.scoreSignal(event, match, profile, teamsByCode, undefined, Date.now());
  assert.ok(scored.priority >= 75);
  assert.equal(scored.level, "High priority");
  assert.equal(scored.factors.severity, 96);
  assert.ok(scored.factors.impact >= 90);
  assert.equal(scored.factors.relevance, 100);
  assert.ok(scored.factors.recency >= 80);
  const countrySignal = intelligence.scoreSignal(
    { kind: "Shot", offset: 1 },
    { id: "region-match", sport: "Football", region: "England", teamCodes: [], teams: [] },
    { sports: [], teams: [], matches: [], players: [], countries: ["England"] },
    new Map(),
    undefined,
    Date.now(),
  );
  assert.equal(countrySignal.factors.relevance, 73);

  const first = intelligence.simulateMatch({ minute: 60, homeScore: 1, awayScore: 1, homeRate: 1.35, awayRate: 1.15 }, 10000, 2024);
  const second = intelligence.simulateMatch({ minute: 60, homeScore: 1, awayScore: 1, homeRate: 1.35, awayRate: 1.15 }, 10000, 2024);
  assert.deepEqual(first.probabilities, second.probabilities);
  const sum = first.probabilities.home + first.probabilities.draw + first.probabilities.away;
  assert.ok(Math.abs(sum - 100) <= 0.2);

  const { footballDetailEvents } = await import("../src/services/liveData.js");
  const normalized = footballDetailEvents("football-123", { events: [{
    type: "Goal", detail: "Normal Goal", time: { elapsed: 72, extra: null },
    team: { id: 42, name: "Arsenal" }, player: { id: 7, name: "Test Player" }, assist: { id: 8, name: "Assist Player" },
  }, {
    type: "Goal", detail: "Normal Goal", time: { elapsed: 72, extra: null },
    team: { id: 42, name: "Arsenal" }, player: { id: 7, name: "Test Player" }, assist: { id: 8, name: "Assist Player" },
  }] });
  assert.equal(normalized.length, 1, "duplicate provider events must collapse to one stable event");
  assert.equal(normalized[0].providerPayload.player.name, "Test Player");
});

test("Rapid Vienna-style timeline becomes signals and uses meaningful team codes", async () => {
  const { footballFixture, footballDetailEvents } = await import("../src/services/liveData.js");
  const fixture = footballFixture({
    fixtureId: 1561981,
    fixture: { venue: { name: "Allianz Stadion" } },
    status: { short: "FT", elapsed: 90, long: "Match Finished" },
    league: { name: "Bundesliga", country: "Austria" },
    teams: {
      home: { id: 781, name: "Rapid Vienna", logo: "https://example.com/rapid.png" },
      away: { id: 1026, name: "Lask Linz", logo: "https://example.com/lask.png" },
    },
    goals: { home: 1, away: 1 },
  });
  assert.deepEqual(fixture.match.team_codes, ["RV", "LL"]);
  assert.ok(fixture.match.team_codes.every((code) => !/^F[0-9]/.test(code)));

  const events = footballDetailEvents(fixture.match.id, { events: [
    { type: "Goal", detail: "Normal Goal", time: { elapsed: 21 }, team: { id: 781, name: "Rapid Vienna" }, player: { id: 9001, name: "Miguel Freckleton" } },
    { type: "Card", detail: "Yellow Card", time: { elapsed: 27 }, team: { id: 781, name: "Rapid Vienna" }, player: { id: 9002, name: "Ercan Kara" } },
    { type: "Card", detail: "Red Card", time: { elapsed: 88 }, team: { id: 1026, name: "Lask Linz" }, player: { id: 9003, name: "Melayro Bogarde" } },
  ]});
  assert.equal(events.length, 3);
  assert.ok(events.some((event) => event.kind === "Goal" && event.providerPayload.minute === 21));
  assert.ok(events.some((event) => event.kind === "Red card" && event.providerPayload.minute === 88));
  assert.equal(new Set(events.map((event) => event.id)).size, 3);
});

test("live football fixtures and F1 archive normalize without fictional data", async () => {
  const { footballFixture, f1Match } = await import("../src/services/liveData.js");
  const football = footballFixture({
    fixtureId: 123,
    fixture: { date: "2026-12-06T14:30:00+05:30", timestamp: 1765011600, timezone: "Asia/Kolkata", venue: { name: "Test Stadium" } },
    status: { short: "1H", elapsed: 27, long: "First Half" },
    league: { id: 39, name: "Premier League", country: "England", logo: "league.png" },
    teams: {
      home: { id: 42, name: "Arsenal", logo: "https://example.com/arsenal.png" },
      away: { id: 49, name: "Chelsea", logo: "https://example.com/chelsea.png" },
    },
    goals: { home: 1, away: 0 },
  });
  assert.equal(football.match.status, "Live");
  assert.deepEqual(football.match.scores, ["1", "0"]);
  assert.equal(football.match.team_codes.length, 2);

  const f1 = f1Match({ raceId: 101, season: 2024, competition: { name: "Abu Dhabi Grand Prix" }, circuit: { name: "Yas Marina" }, status: "Completed" });
  assert.equal(f1.match.status, "Finished");
  assert.equal(f1.match.historical, true);
  assert.match(f1.match.league, /Grand Prix/);
});

test("additional REST endpoints", async () => {
  const c = client();
  assert.equal((await c.get("health")).json.status, "ok");
  const signals = (await c.get("signals?sport=Cricket")).json;
  assert.ok(signals.events.length > 0);
  assert.ok(signals.events.every((e, i, a) => i === 0 || a[i - 1].priority >= e.priority));
  assert.ok(signals.counts.high > 0);
  const found = (await c.get("players?q=Odegaard")).json.players;
  assert.deepEqual(found.map((p) => p.id), ["odegaard"]);
  const match = (await c.get("matches/ars-che")).json;
  assert.equal(match.match.id, "ars-che");
  assert.ok(match.scenarios.length === 2 && match.players.length > 0);
  assert.equal((await c.get("matches?status=Upcoming")).json.matches.length, 5);
  const playerDetails = (await c.get("players/saka")).json;
  assert.equal(playerDetails.events.length, 2);
  assert.equal(playerDetails.player.stats.Goals, 2);
  assert.equal(playerDetails.player.form.length, 5);
  assert.equal((await c.get("teams?sport=Formula 1")).json.teams.length, 6);
});
