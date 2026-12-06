export const SIGNAL_WEIGHTS = { severity: 0.35, impact: 0.30, relevance: 0.20, recency: 0.15 };

export function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

export function severityForEvent(event) {
  const kind = String(event.kind || "").toLowerCase();
  if (kind.includes("kickoff") || kind.includes("kick-off") || kind.includes("match start") || kind.includes("period start")) return event.severity ?? 20;
  if (kind.includes("red card") || kind === "goal" || kind === "own goal") return event.severity ?? 96;
  if (kind.includes("penalty") || kind.includes("var")) return event.severity ?? 88;
  if (kind.includes("yellow card") || kind.includes("substitution")) return event.severity ?? 58;
  if (kind.includes("match completion")) return event.severity ?? 70;
  return event.severity ?? 50;
}

export function impactForEvent(event, match) {
  const kind = String(event.kind || "").toLowerCase();
  if (kind.includes("kickoff") || kind.includes("kick-off") || kind.includes("match start") || kind.includes("period start")) return event.impact ?? 20;
  if (!event.providerPayload && Number.isFinite(event.impact)) return event.impact;
  const minute = event.providerPayload?.minute ?? event.minute ?? null;
  const minuteFactor = minute != null ? clamp(minute / 90 * 100) : 50;
  let base = 55;
  if (kind.includes("goal") || kind.includes("penalty")) base = 96;
  if (kind.includes("red card") || kind.includes("var")) base = 92;
  if (kind.includes("yellow card") || kind.includes("substitution")) base = 68;
  if (kind.includes("match completion")) base = 82;
  const leadContext = match?.status === "Live" && minute != null && minute >= 75 ? 8 : 0;
  return clamp(Math.round((event.impact ?? base) * 0.8 + minuteFactor * 0.2 + leadContext));
}

export function recencyForEvent(event, now = Date.now()) {
  if (event.updatedAt) {
    const ageMinutes = Math.max(0, (now - new Date(event.updatedAt).getTime()) / 60000);
    return clamp(100 - ageMinutes * 2);
  }
  const minute = event.providerPayload?.minute ?? event.minute;
  if (Number.isFinite(minute)) return clamp(100 - Math.max(0, 120 - minute) * 0.35);
  return clamp(100 - (event.offset || 0) * 2);
}

export function relevanceForEvent(event, match, profile, teamsByCode) {
  const favoriteTeam = match?.teamCodes?.some((code) => profile?.teams?.includes(teamsByCode?.get(code)?.name))
    || match?.teams?.some((team) => profile?.teams?.includes(team.name))
    || false;
  let score = 65;
  if (profile?.sports?.includes(match?.sport)) score += 12;
  if (profile?.matches?.includes(match?.id)) score += 15;
  if (favoriteTeam) score += 12;
  if (profile?.countries?.includes(match?.region)) score += 8;
  if (event.player && profile?.players?.includes(event.player)) score += 6;
  return clamp(score);
}

export function scoreSignal(event, match, profile, teamsByCode, weights = SIGNAL_WEIGHTS, now = Date.now()) {
  const severity = severityForEvent(event);
  const impact = impactForEvent(event, match);
  const relevance = relevanceForEvent(event, match, profile, teamsByCode);
  const recency = recencyForEvent(event, now);
  const priority = Math.round(
    weights.severity * severity + weights.impact * impact + weights.relevance * relevance + weights.recency * recency,
  );
  return {
    priority,
    level: priority >= 75 ? "High priority" : priority >= 40 ? "Worth watching" : "Routine",
    factors: { severity, impact, relevance, recency },
  };
}

export function poisson(lambda, seededRandom = Math.random) {
  if (!Number.isFinite(lambda) || lambda < 0) throw new Error("Poisson lambda must be a non-negative finite number.");
  if (lambda === 0) return 0;
  const limit = Math.exp(-lambda);
  let product = 1;
  let count = 0;
  do { count += 1; product *= seededRandom(); } while (product > limit);
  return count - 1;
}

export function createSeededRandom(seed = 2024) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function simulateMatch(input = {}, iterations = 10000, seed = 2024) {
  const random = createSeededRandom(seed);
  const minute = clamp(Number(input.minute ?? 0), 0, 90);
  const remaining = Math.max(0, 90 - minute);
  const homeScore = Math.max(0, Number(input.homeScore ?? 0));
  const awayScore = Math.max(0, Number(input.awayScore ?? 0));
  const homeRate = Math.max(0.05, Number(input.homeRate ?? 1.35));
  const awayRate = Math.max(0.05, Number(input.awayRate ?? 1.15));
  const homeMultiplier = Math.max(0.1, Number(input.homeMultiplier ?? 1));
  const awayMultiplier = Math.max(0.1, Number(input.awayMultiplier ?? 1));
  const homeLambda = homeRate * (remaining / 90) * homeMultiplier;
  const awayLambda = awayRate * (remaining / 90) * awayMultiplier;
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let remainingHomeGoals = 0;
  let remainingAwayGoals = 0;

  for (let i = 0; i < iterations; i++) {
    const homeGoals = poisson(homeLambda, random);
    const awayGoals = poisson(awayLambda, random);
    remainingHomeGoals += homeGoals;
    remainingAwayGoals += awayGoals;
    const finalHome = homeScore + homeGoals;
    const finalAway = awayScore + awayGoals;
    if (finalHome > finalAway) homeWins++;
    else if (finalHome === finalAway) draws++;
    else awayWins++;
  }

  const percentages = (value) => Math.round((value / iterations) * 1000) / 10;
  return {
    iterations,
    seed,
    probabilities: {
      home: percentages(homeWins),
      draw: percentages(draws),
      away: percentages(awayWins),
    },
    expectedRemainingGoals: {
      home: Math.round((remainingHomeGoals / iterations) * 100) / 100,
      away: Math.round((remainingAwayGoals / iterations) * 100) / 100,
    },
    assumptions: {
      measured: ["Current score", "Match minute", "Remaining match time"],
      estimated: ["Team scoring rates", "Team attacking multipliers"],
      fallback: input.useFallback === true,
    },
  };
}