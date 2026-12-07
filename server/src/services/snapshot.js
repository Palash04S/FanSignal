// Pure functions: given the catalogue and a user's profile, build the matchday
import { scoreSignal } from "./intelligence.js";
// the user sees. No database access here, so the logic is easy to test.

export const LEVELS = { high: "High priority", watch: "Worth watching", routine: "Routine" };

export function levelFor(priority) {
  return priority >= 75 ? LEVELS.high : priority >= 40 ? LEVELS.watch : LEVELS.routine;
}

export function replayEvents(catalog) {
  return catalog.events.filter((e) => e.replayStep > 0).sort((a, b) => a.replayStep - b.replayStep);
}

/** Team (and driver) names a user can pick as favourites. */
export function selectableTeamNames(catalog) {
  return [
    ...new Set([
      ...catalog.teams.map((t) => t.name),
      ...catalog.matches.flatMap((m) => m.teams.map((t) => t.name)),
    ]),
  ];
}

/** Relevance (0–100) of an event to this user. */
export function relevance(event, match, profile, teamsByCode) {
  const favouriteTeam =
    match.teamCodes.some((code) => profile.teams.includes(teamsByCode.get(code)?.name)) ||
    match.teams.some((t) => profile.teams.includes(t.name));
  return Math.min(
    100,
    65 +
      12 * profile.matches.includes(match.id) +
      10 * profile.sports.includes(match.sport) +
      8 * (profile.countries || []).includes(match.region) +
      10 * (event.player !== null && profile.players.includes(event.player)) +
      10 * favouriteTeam,
  );
}

/** Round half to even (as Python's round does), so x.5 scores are stable. */
export function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export function priority(event, rel, weights) {
  const recency = Math.max(0, 100 - event.offset * 2);
  return roundHalfEven(
    weights.severity * event.severity +
      weights.impact * event.impact +
      weights.relevance * rel +
      weights.recency * recency,
  );
}

const toApiEvent = (e) => ({
  id: e.id,
  match: e.match,
  clock: e.clock,
  offset: e.offset,
  title: e.title,
  body: e.body,
  why: e.why,
  kind: e.kind,
  player: e.player,
  severity: e.severity,
  impact: e.impact,
  providerPayload: e.providerPayload || null,
});

const toApiMatch = (m) => ({
  id: m.id,
  sport: m.sport,
  league: m.league,
  region: m.region,
  teams: m.teams,
  scores: m.scores,
  status: m.status,
  clock: m.clock,
  venue: m.venue,
  day: m.day,
  teamCodes: m.teamCodes,
  lastUpdated: m.lastUpdated || null,
  isDemo: m.isDemo,
  historical: m.historical || false,
  dataSource: m.dataSource || null,
});

/**
 * Apply the user's replay position and score every event.
 * The catalogue is never modified: actual data stays intact for every user.
 */
export function snapshot(catalog, profile, weights) {
  const matches = structuredClone(catalog.matches).map(toApiMatch);
  const byId = new Map(matches.map((m) => [m.id, m]));
  const step = profile.replay;
  const played = replayEvents(catalog).filter((e) => e.replayStep <= step && byId.has(e.match));
  const base = catalog.events.filter((e) => !e.replayStep && byId.has(e.match)).map(toApiEvent);

  // Each replayed event pushes earlier events two minutes into the past.
  for (const e of base) e.offset += 2 * step;
  const replayed = played.map((e) => ({ ...toApiEvent(e), offset: 2 * (step - e.replayStep) }));
  for (const e of played) {
    const m = byId.get(e.match);
    if (m && e.matchPatch) Object.assign(m, structuredClone(e.matchPatch));
  }

  const events = [...replayed, ...base].sort((a, b) => a.offset - b.offset);
  const teamsByCode = new Map(catalog.teams.map((t) => [t.short, t]));
  for (const e of events) {
    const m = byId.get(e.match);
    const scored = scoreSignal(e, m, profile, teamsByCode, weights);
    e.priority = scored.priority;
    e.level = scored.level;
    e.factors = scored.factors;
  }
  return { matches, events };
}

/** Players with their team hydrated from the directory. */
export function apiPlayers(catalog) {
  const teamsByCode = new Map(catalog.teams.map((t) => [`${t.sport}:${t.short}`, t]));
  const teamsByProviderId = new Map(
    catalog.teams
      .filter((t) => t.providerTeamId)
      .map((t) => [`${t.sport}:${t.providerTeamId}`, t]),
  );
  return catalog.players.map((p) => {
    const t = (p.providerTeamId && teamsByProviderId.get(`${p.sport}:${p.providerTeamId}`))
      || teamsByCode.get(`${p.sport}:${p.teamCode}`)
      || {
      name: p.teamName || p.teamCode || "Unknown team", short: p.teamCode || "TEAM", image: "", colour: "#7CFF4F", sport: p.sport, competition: "",
    };
    return {
      id: p.id,
      name: p.name,
      sport: p.sport,
      team: {
        name: t.name, short: t.short, image: t.image || p.image || "", colour: t.colour,
        sport: t.sport, competition: t.competition, providerTeamId: t.providerTeamId || null,
      },
      country: p.country || null,
      teamKnown: Boolean(t.providerTeamId || teamsByCode.has(`${p.sport}:${p.teamCode}`) || p.teamName),
      role: p.role,
      stats: Object.fromEntries(
        Object.entries(p.stats || {}).filter(([, value]) => value !== null && value !== undefined && value !== ""),
      ),
      form: p.form || [],
      image: p.image || null,
      partial: p.partial || false,
    };
  });
}

/**
 * Catch Me Up: important events (priority ≥ 40) for one match, oldest first.
 * With scope "missed", include replay events released since the visit and live
 * events that were not present in the event snapshot saved at that visit.
 */
export function recapEvents(catalog, events, profile, matchId, scope) {
  const visit = profile.visited[matchId] || null;
  const since = visit ? visit.replay : 0;
  const freshReplay = new Set(
    replayEvents(catalog)
      .filter((e) => e.replayStep > since && e.replayStep <= profile.replay)
      .map((e) => e.id),
  );
  const replayIds = new Set(replayEvents(catalog).map((event) => event.id));
  const visitedEventIds = new Set(visit?.eventIds || []);
  const timeline = [...events]
    .reverse()
    .filter(
      (e) => {
        if (e.match !== matchId || e.priority < 40) return false;
        if (scope === "match" || !visit) return true;
        return replayIds.has(e.id)
          ? freshReplay.has(e.id)
          : !visitedEventIds.has(e.id);
      },
    );
  return { events: timeline, visited: visit };
}
