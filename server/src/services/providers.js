// External sports data providers.
// API keys remain on the server.
// Results are cached in MongoDB to respect API rate limits.

export class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export const SOURCE_NAMES = {
  football: "API-Football",
  cricket: "CricAPI / Sportmonks",
  f1: "API-Sports Formula 1",
};

const inflight = new Map();

// --------------------------------------------------
// Common helper functions
// --------------------------------------------------

async function getJson(url, options, timeoutMs) {
  const r = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs),
  });

  let data = null;

  try {
    data = await r.json();
  } catch {
    data = null;
  }

  return {
    status: r.status,
    ok: r.ok,
    data,
  };
}

const score = (v) =>
  v === null || v === undefined ? "–" : String(v);

// Get current date in Indian timezone
function getToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === "year").value;
  const month = parts.find((p) => p.type === "month").value;
  const day = parts.find((p) => p.type === "day").value;

  return `${year}-${month}-${day}`;
}

// Validate API-Sports responses
function validateApiSports(r, provider) {
  if (r.status === 401 || r.status === 403) {
    throw new HttpError(
      503,
      `${provider}: Invalid API key or access denied.`
    );
  }

  if (r.status === 429) {
    throw new HttpError(
      429,
      `${provider}: API request limit reached.`
    );
  }

  if (!r.ok) {
    throw new HttpError(
      503,
      `${provider}: HTTP ${r.status}`
    );
  }

  const errors = r.data?.errors;

  if (
    errors &&
    (Array.isArray(errors)
      ? errors.length > 0
      : Object.keys(errors).length > 0)
  ) {
    const message =
      typeof errors === "string"
        ? errors
        : Object.values(errors).join(" ");

    throw new HttpError(
      503,
      `${provider}: ${message}`
    );
  }

  if (!Array.isArray(r.data?.response)) {
    throw new HttpError(
      503,
      `${provider}: Unexpected response format.`
    );
  }

  return r.data.response;
}

// --------------------------------------------------
// Football - API-Football
// --------------------------------------------------

async function fetchFootball(cfg) {
  if (!cfg.apiFootballKey) {
    throw new HttpError(
      409,
      "No API-Football key configured."
    );
  }

  const today = getToday();

  const url =
    "https://v3.football.api-sports.io/fixtures" +
    `?date=${today}&timezone=Asia%2FKolkata`;

  const r = await getJson(
    url,
    {
      headers: {
        "x-apisports-key": cfg.apiFootballKey,
      },
    },
    cfg.timeoutMs
  );

  const fixtures = validateApiSports(r, "API-Football");

  return fixtures.map((x) => ({
    provider: "api-football",
    fixtureId: x.fixture?.id ?? null,
    date: x.fixture?.date ?? null,
    timestamp: x.fixture?.timestamp ?? null,
    timezone: x.fixture?.timezone ?? null,
    venue: x.fixture?.venue?.name ?? null,
    status: x.fixture?.status ?? null,
    league: x.league ?? null,
    teams: x.teams ?? null,
    goals: x.goals ?? null,
    score: x.score ?? null,
  }));
}

// --------------------------------------------------
// Formula 1 - API-Sports
// --------------------------------------------------

async function fetchFormula1(cfg) {
  const apiKey = cfg.apiF1Key || cfg.apiFootballKey;

  if (!apiKey) {
    throw new HttpError(
      409,
      "No Formula 1 API key configured."
    );
  }

  const season = cfg.f1Season || 2024;

  const url =
    "https://v1.formula-1.api-sports.io/races" +
    `?season=${season}&type=Race`;

  const r = await getJson(
    url,
    {
      headers: {
        "x-apisports-key": apiKey,
      },
    },
    cfg.timeoutMs
  );

  const races = validateApiSports(
    r,
    "API-Sports Formula 1"
  );

  return races.map((x) => ({
    provider: "api-sports-f1",
    raceId: x.id ?? null,
    competition: x.competition ?? null,
    circuit: x.circuit ?? null,
    date: x.date ?? null,
    status: x.status ?? null,
    season: x.season ?? season,
  }));
}

// --------------------------------------------------
// Cricket - CricAPI
// --------------------------------------------------

async function fetchCricApi(cfg) {
  const url =
    "https://api.cricapi.com/v1/currentMatches" +
    `?apikey=${encodeURIComponent(cfg.cricApiKey)}` +
    "&offset=0";

  const r = await getJson(
    url,
    {},
    cfg.timeoutMs
  );

  if (r.status === 429) {
    throw new HttpError(
      429,
      "CricAPI request limit reached."
    );
  }

  if (!r.ok) {
    throw new HttpError(
      503,
      `CricAPI HTTP ${r.status}`
    );
  }

  if (r.data?.status !== "success") {
    throw new HttpError(
      503,
      "CricAPI could not supply matches. Check your API key and quota."
    );
  }

  const matches = r.data?.data || [];

  if (!Array.isArray(matches)) {
    throw new HttpError(
      503,
      "CricAPI returned an unexpected response."
    );
  }

  return matches.map((x) => {
    const scores = Array.isArray(x.score)
      ? x.score
          .map(
            (s) =>
              `${s.inning || "Innings"}: ` +
              `${score(s.r)}/${score(s.w)} ` +
              `(${score(s.o)} ov)`
          )
          .join(" | ")
      : "";

    return {
      provider: "cricapi",
      matchId: x.id ?? null,
      name: x.name ?? null,
      teams: Array.isArray(x.teamInfo) ? x.teamInfo : (Array.isArray(x.teams) ? x.teams : []),
      matchType: x.matchType ?? null,
      tournament: x.series ?? x.tournament ?? null,
      venue: x.venue ?? null,
      date: x.dateTimeGMT ?? x.date ?? null,
      status: x.status ?? null,
      score: Array.isArray(x.score) ? x.score : [],
    };
  });
}

// --------------------------------------------------
// Cricket - Sportmonks (alternative provider)
// --------------------------------------------------

async function fetchSportmonks(cfg) {
  const url =
    "https://cricket.sportmonks.com/api/v2.0/livescores" +
    "?include=localteam,visitorteam,runs&api_token=" +
    encodeURIComponent(cfg.sportmonksToken);

  const r = await getJson(
    url,
    {},
    cfg.timeoutMs
  );

  if (!r.ok) {
    throw new HttpError(
      503,
      `Sportmonks HTTP ${r.status}`
    );
  }

  const matches = r.data?.data || [];

  if (!Array.isArray(matches)) {
    throw new HttpError(
      503,
      "Sportmonks returned an unexpected response."
    );
  }

  return matches.map((x) => ({
    provider: "sportmonks",
    matchId: x.id ?? null,
    teams: [x.localteam, x.visitorteam].filter(Boolean),
    name: x.name ?? null,
    status: x.status ?? null,
    venue: x.venue?.name ?? null,
    date: x.start_date ?? x.date ?? null,
    runs: Array.isArray(x.runs) ? x.runs : [],
  }));
}

// --------------------------------------------------
// Select the correct sports provider
// --------------------------------------------------

async function fetchFresh(kind, cfg) {
  if (kind === "football") {
    return fetchFootball(cfg);
  }

  if (kind === "f1") {
    return fetchFormula1(cfg);
  }

  if (kind === "cricket") {
    if (cfg.cricApiKey) {
      return fetchCricApi(cfg);
    }

    if (cfg.sportmonksToken) {
      return fetchSportmonks(cfg);
    }

    throw new HttpError(
      409,
      "No cricket API key configured. Configure CRICAPI_KEY or a Sportmonks token."
    );
  }

  throw new HttpError(404, "Unknown source.");
}

// --------------------------------------------------
// Determine the active provider name
// --------------------------------------------------

function getSourceName(kind, cfg) {
  if (kind === "cricket") {
    return cfg.cricApiKey ? "CricAPI" : "Sportmonks";
  }

  return SOURCE_NAMES[kind];
}

// --------------------------------------------------
// Fetch provider data with MongoDB caching
// --------------------------------------------------

export async function fetchSource(repo, kind, cfg) {
  if (!Object.hasOwn(SOURCE_NAMES, kind)) {
    throw new HttpError(404, "Unknown source.");
  }

  const source = getSourceName(kind, cfg);

  // Return cached data when available
  const cached = await repo.getProviderCache(kind);

  if (cached && cached.source === source) {
    return { ...cached, stale: false };
  }

  // Prevent duplicate simultaneous API requests
  if (!inflight.has(kind)) {
    inflight.set(
      kind,
      (async () => {
        try {
          const items = await fetchFresh(kind, cfg);

          const result = {
            source,
            items,
            fetchedAt: new Date().toISOString(),
            stale: false,
          };

          await repo.setProviderCache(kind, result, cfg.cacheSeconds);
          return result;
        } catch (err) {
          const stale = await repo.getProviderCacheAny?.(kind);
          if (stale && stale.source === source) return { ...stale, stale: true };
          if (err instanceof HttpError) {
            throw err;
          }

          if (
            err.name === "TimeoutError" ||
            err.name === "AbortError"
          ) {
            throw new HttpError(
              503,
              "The sports provider took too long to respond."
            );
          }

          console.error(
            `[providers] ${kind} request failed:`,
            err.name
          );

          throw new HttpError(
            503,
            "The sports provider is currently unavailable."
          );
        } finally {
          inflight.delete(kind);
        }
      })()
    );
  }

  return inflight.get(kind);
}

export async function fetchFootballTeamSquad(repo, teamId, cfg) {
  if (!cfg.apiFootballKey) throw new HttpError(409, "No API-Football key configured.");
  if (!teamId) throw new HttpError(422, "A team ID is required.");
  const key = `football-team-squad:${teamId}`;
  const cached = await repo.getProviderCache(key);
  if (cached) return cached;
  const inflightKey = `squad:${key}`;
  if (!inflight.has(inflightKey)) {
    inflight.set(inflightKey, (async () => {
      const r = await getJson(
        `https://v3.football.api-sports.io/players/squads?team=${encodeURIComponent(teamId)}`,
        { headers: { "x-apisports-key": cfg.apiFootballKey } },
        cfg.timeoutMs,
      );
      let squad = [];
      try { squad = validateApiSports(r, "API-Football"); } catch (err) { if (err.status === 429) throw err; }
      const result = { source: "API-Football", fetchedAt: new Date().toISOString(), stale: false, squad };
      await repo.setProviderCache(key, result, cfg.cacheSeconds);
      return result;
    })().finally(() => inflight.delete(inflightKey)));
  }
  try { return await inflight.get(inflightKey); }
  catch (err) {
    const stale = await repo.getProviderCacheAny?.(key);
    if (stale) return { ...stale, stale: true };
    throw err;
  }
}

export async function fetchFootballFixtureDetails(repo, fixtureId, cfg) {
  if (!cfg.apiFootballKey) throw new HttpError(409, "No API-Football key configured.");
  if (!fixtureId) throw new HttpError(422, "A fixture ID is required.");
  const key = `football-fixture:${fixtureId}`;
  const inflightKey = `details:${key}`;
  const cached = await repo.getProviderCache(key);
  if (cached) return cached;

  if (!inflight.has(inflightKey)) {
    inflight.set(inflightKey, (async () => {
      const endpoints = [
        ["events", "fixtures/events"],
        ["lineups", "fixtures/lineups"],
        ["players", "fixtures/players"],
        ["statistics", "fixtures/statistics"],
      ];
      const details = {};
      for (const [name, path] of endpoints) {
        const r = await getJson(
          `https://v3.football.api-sports.io/${path}?fixture=${encodeURIComponent(fixtureId)}`,
          { headers: { "x-apisports-key": cfg.apiFootballKey } },
          cfg.timeoutMs,
        );
        try {
          details[name] = validateApiSports(r, "API-Football");
        } catch (err) {
          if (err.status === 429) throw err;
          details[name] = [];
        }
      }
      const result = { source: "API-Football", fetchedAt: new Date().toISOString(), stale: false, details };
      await repo.setProviderCache(key, result, cfg.cacheSeconds);
      return result;
    })().finally(() => inflight.delete(inflightKey)));
  }

  try {
    return await inflight.get(inflightKey);
  } catch (err) {
    const stale = await repo.getProviderCacheAny?.(key);
    if (stale) return { ...stale, stale: true };
    throw err;
  }
}