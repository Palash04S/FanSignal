// End-to-end API tests. By default they use an in-memory test repository.
// Set MONGODB_URI_TEST to run the same suite against a real MongoDB
// (a database named fansignal_test is dropped and re-created).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { seedDatabase } from "../src/seed/seed.js";
import { MemoryRepository } from "./helpers/memoryRepository.js";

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

async function startApp(options = {}) {
  const s = createApp({ repo, config: { ...config, ...options.config }, aiCall: options.aiCall });
  const srv = await new Promise((resolve) => {
    const x = s.listen(0, "127.0.0.1", () => resolve(x));
  });
  servers.push(srv);
  return "http://127.0.0.1:" + srv.address().port;
}

/** A browser-like client that keeps its guest cookie. */
function client(url = base) {
  let cookie = "";
  const call = async (path, method = "GET", body) => {
    const r = await fetch(url + "/api/" + path, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: r.status, headers: r.headers, json: await r.json() };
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
  const r = await fetch(base + "/api/dashboard");
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /^fs_guest=[0-9a-f]{32};/);
  assert.match(cookie, /HttpOnly/);
  assert.equal(r.headers.get("cache-control"), "no-store");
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

test("smart signal and simulation calculations are deterministic", async () => {
  const intelligence = await import("../src/services/intelligence.js");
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
  assert.equal((await c.get("players/saka")).json.events.length, 2);
  assert.equal((await c.get("teams?sport=Formula 1")).json.teams.length, 6);
});
