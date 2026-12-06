const statusMap = {
  TBA: "Upcoming", NS: "Upcoming", TBD: "Upcoming",
  "1H": "Live", HT: "Live", "2H": "Live", ET: "Live", BT: "Live", P: "Live",
  SUSP: "Live", INT: "Live", LIVE: "Live",
  FT: "Finished", AET: "Finished", PEN: "Finished", CANC: "Finished", PST: "Finished", ABD: "Finished", AWD: "Finished", WO: "Finished",
};

function footballStatus(raw) {
  const code = String(raw?.short || raw?.status || "").trim().toUpperCase();
  return statusMap[code] || (raw?.elapsed != null ? "Live" : "Upcoming");
}

function safeText(value, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function footballClock(raw) {
  if (raw.status?.elapsed != null) return `${raw.status.elapsed}'`;
  if (raw.fixture?.timestamp) {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(new Date(raw.fixture.timestamp * 1000));
  }
  return safeText(raw.status?.long, "Scheduled");
}

function teamAbbreviation(name, providerId) {
  const cleaned = safeText(name, "Team").replace(/[^A-Za-z0-9 ]/g, " ").trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.map((word) => word[0]).join("").slice(0, 4).toUpperCase();
  return cleaned.slice(0, 3).toUpperCase() || `T${providerId}`;
}

function footballFixture(raw) {
  const fixtureId = raw.fixtureId;
  if (!fixtureId) return null;
  const home = raw.teams?.home || {};
  const away = raw.teams?.away || {};
  const homeCode = teamAbbreviation(home.name, home.id);
  const awayCode = teamAbbreviation(away.name, away.id);
  const matchId = `football-${fixtureId}`;
  const teams = [
    { name: safeText(home.name, "Home team"), short: homeCode, image: safeText(home.logo, ""), colour: "#7CFF4F", sport: "Football", competition: safeText(raw.league?.name, "Football"), providerTeamId: String(home.id || "") },
    { name: safeText(away.name, "Away team"), short: awayCode, image: safeText(away.logo, ""), colour: "#7CFF4F", sport: "Football", competition: safeText(raw.league?.name, "Football"), providerTeamId: String(away.id || "") },
  ];
  const status = footballStatus(raw.status);
  return {
    teams,
    match: {
      id: matchId,
      provider_match_id: matchId,
      sport: "Football",
      league: safeText(raw.league?.name, "Football"),
      region: safeText(raw.league?.country, ""),
      teams,
      team_codes: [homeCode, awayCode],
      scores: [raw.goals?.home == null ? (status === "Upcoming" ? "–" : "0") : String(raw.goals.home), raw.goals?.away == null ? (status === "Upcoming" ? "–" : "0") : String(raw.goals.away)],
      status,
      clock: footballClock(raw),
      venue: safeText(raw.venue, "Venue unavailable"),
      day: 0,
      is_live: status === "Live",
      is_demo: false,
      data_source: "API-Football",
      historical: false,
      provider_match_id: matchId,
      source_match_id: String(fixtureId),
      last_updated: new Date(),
      source_payload: raw,
    },
  };
}

function cricketMatch(raw) {
  const matchId = String(raw.matchId || raw.id || raw.name || "unknown");
  if (!matchId || matchId === "unknown") return null;
  const names = Array.isArray(raw.teams)
    ? raw.teams.map((team) => typeof team === "string" ? team : team.name).filter(Boolean)
    : [];
  if (names.length < 2) return null;
  const homeCode = teamAbbreviation(names[0], `${matchId}-H`);
  const awayCode = teamAbbreviation(names[1], `${matchId}-A`);
  const teams = [
    { name: names[0], short: homeCode, image: "", colour: "#7CFF4F", sport: "Cricket", competition: safeText(raw.tournament, "Cricket"), providerTeamId: String((Array.isArray(raw.teams) ? raw.teams[0]?.id : null) || matchId + "-H") },
    { name: names[1], short: awayCode, image: "", colour: "#7CFF4F", sport: "Cricket", competition: safeText(raw.tournament, "Cricket"), providerTeamId: String((Array.isArray(raw.teams) ? raw.teams[1]?.id : null) || matchId + "-A") },
  ];
  const scores = Array.isArray(raw.score) ? raw.score.map((inning) => {
    const runs = inning.r == null ? "–" : String(inning.r);
    const wickets = inning.w == null ? "" : `/${inning.w}`;
    const overs = inning.o == null ? "" : ` (${inning.o} ov)`;
    return `${runs}${wickets}${overs}`;
  }) : [];
  const statusText = safeText(raw.status, "Status unavailable");
  const status = /live|innings|need|bat|ball/i.test(statusText) ? "Live" : /result|won|draw|tie|complete/i.test(statusText) ? "Finished" : "Upcoming";
  return { teams, match: {
    id: `cricket-${matchId}`, provider_match_id: `cricket-${matchId}`,
    sport: "Cricket", league: safeText(raw.tournament, "Cricket"), region: "",
    teams, team_codes: [homeCode, awayCode], scores: scores.length >= 2 ? scores.slice(0, 2) : [scores[0] || "–", "–"],
    status, clock: statusText, venue: safeText(raw.venue, "Venue unavailable"), day: 0,
    is_live: status === "Live", is_demo: false, data_source: raw.provider === "sportmonks" ? "Sportmonks" : "CricAPI",
    historical: false, source_match_id: matchId, last_updated: new Date(), source_payload: raw,
  } };
}

function f1Match(raw) {
  const raceId = String(raw.raceId || "unknown");
  if (raceId === "unknown") return null;
  const season = raw.season || 2024;
  const circuitName = safeText(raw.circuit?.name, "Formula 1 circuit");
  const raceName = safeText(raw.competition?.name, circuitName);
  const team = { name: raceName, short: `F1-${raceId}`, image: "", colour: "#7CFF4F", sport: "Formula 1", competition: `${season} Historical Data` };
  return { teams: [team], match: {
    id: `f1-${season}-${raceId}`, provider_match_id: `f1-${season}-${raceId}`,
    sport: "Formula 1", league: raceName, region: safeText(raw.competition?.location?.country, ""),
    teams: [team], team_codes: [team.short], scores: ["–", "–"], status: "Finished", clock: safeText(raw.status, "Completed"),
    venue: circuitName, day: 0, is_live: false, is_demo: false,
    data_source: "API-Sports Formula 1", historical: true, source_match_id: raceId,
    last_updated: new Date(), source_payload: raw,
  } };
}

export async function refreshLiveCatalog(repo, config) {
  const { fetchSource } = await import("./providers.js");
  const teams = []; const matches = []; const events = [];
  const sources = {};

  for (const sport of ["football", "cricket", "f1"]) {
    try {
      const result = await fetchSource(repo, sport, config.providers);
      sources[sport] = {
        source: result.source,
        freshness: result.stale ? "Cached data" : "Actual data",
        fetchedAt: result.fetchedAt || null,
        historical: sport === "f1",
        count: Array.isArray(result.items) ? result.items.length : 0,
      };
      if (!Array.isArray(result.items)) continue;
      for (const item of result.items) {
        const normalized = sport === "football" ? footballFixture(item) : sport === "cricket" ? cricketMatch(item) : f1Match(item);
        if (!normalized) continue;
        teams.push(...normalized.teams);
        matches.push(normalized.match);
      }
    } catch (err) {
      sources[sport] = {
        source: sport === "football" ? "API-Football" : sport === "f1" ? "API-Sports Formula 1" : "CricAPI / Sportmonks",
        freshness: "Data unavailable",
        fetchedAt: null,
        historical: sport === "f1",
        error: err.detail || err.message || "Provider unavailable",
        count: 0,
      };
    }
  }

  await repo.replaceLiveCatalog({ teams, matches, players: [], events, scenarios: [] });
  return { teams, matches, players: [], events, scenarios: [], sources, refreshedAt: new Date().toISOString() };
}

export function footballDetailEvents(matchId, details = {}) {
  const events = Array.isArray(details.events) ? details.events : [];
  const normalized = [];
  const seen = new Set();
  for (const [index, event] of events.entries()) {
    const type = safeText(event.type, "Event");
    const detail = safeText(event.detail, type);
    const minute = event.time?.elapsed ?? null;
    const extra = event.time?.extra ? `+${event.time.extra}` : "";
    const playerName = safeText(event.player?.name, "");
    const assistName = safeText(event.assist?.name, "");
    const teamName = safeText(event.team?.name, "");
    const lowerDetail = detail.toLowerCase();
    const isCard = type === "Card";
    const isSubstitution = type === "subst" || type.toLowerCase() === "substitution";
    const isGoal = type === "Goal" || lowerDetail.includes("goal") || lowerDetail.includes("penalty") || lowerDetail.includes("own goal") || (lowerDetail.includes("missed") && lowerDetail.includes("penalty"));
    const isVar = lowerDetail.includes("var") || lowerDetail.includes("video") || lowerDetail.includes("review");
    if (!isCard && !isSubstitution && !isGoal && !isVar) continue;

    const kind = isGoal
      ? (lowerDetail.includes("missed penalty") ? "Missed penalty" : lowerDetail.includes("penalty") ? "Penalty" : lowerDetail.includes("own goal") ? "Own goal" : "Goal")
      : isCard ? (lowerDetail.includes("red") ? "Red card" : "Yellow card")
      : isSubstitution ? "Substitution" : "VAR decision";
    const providerEventId = `football-event-${matchId}-${event.team?.id || "unknown-team"}-${event.player?.id || "unknown-player"}-${minute ?? index}-${kind.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (seen.has(providerEventId)) continue;
    seen.add(providerEventId);

    const playerText = playerName || teamName || "Unknown player";
    const title = isSubstitution && event.assist?.name
      ? `${playerName || "Player"} replaces ${event.assist.name}`
      : `${playerText}: ${detail}`;
    const body = [teamName, detail, minute != null ? `at ${minute}${extra}'` : ""].filter(Boolean).join(" · ");
    const corrected = lowerDetail.includes("cancelled") || lowerDetail.includes("disallowed") || lowerDetail.includes("removed") || lowerDetail.includes("corrected");

    normalized.push({
      id: providerEventId,
      match: matchId,
      clock: minute == null ? "" : `${minute}${extra}'`,
      offset: minute == null ? 0 : 120 - minute,
      title,
      body,
      why: isVar ? "A VAR decision may change the match situation." : detail,
      kind,
      player: null,
      severity: kind === "Red card" || kind === "Goal" ? 96 : kind === "Own goal" || kind === "Penalty" ? 88 : kind === "Missed penalty" ? 82 : 58,
      impact: kind === "Red card" || kind === "Goal" ? 96 : kind === "Own goal" || kind === "Penalty" ? 90 : 72,
      replayStep: 0,
      matchPatch: null,
      providerPayload: {
        player: event.player ? { id: event.player.id, name: playerName } : null,
        assist: event.assist ? { id: event.assist.id, name: assistName } : null,
        team: event.team ? { id: event.team.id, name: teamName } : null,
        minute,
        extra: event.time?.extra ?? null,
        detail,
        type,
        comment: safeText(event.comments, ""),
        corrected,
      },
    });
  }
  return normalized;
}

export function footballDetailPlayers(matchId, details = {}) {
  const players = new Map();
  const playerGroups = Array.isArray(details.players) ? details.players : [];
  for (const group of playerGroups) {
    const teamName = safeText(group.team?.name, "");
    for (const entry of Array.isArray(group.players) ? group.players : []) {
      const player = entry.player || entry;
      const playerId = String(player.id || "");
      if (!playerId) continue;
      const stats = Array.isArray(entry.statistics) ? entry.statistics[0] || {} : {};
      players.set(playerId, {
        id: `football-player-${playerId}`,
        providerPlayerId: playerId,
        providerTeamId: String(group.team?.id || ""),
        name: safeText(player.name, "Unknown player"),
        sport: "Football",
        teamName,
        role: safeText(stats.games?.position, ""),
        image: safeText(player.photo, ""),
        stats: {
          appearances: stats.games?.appearences ?? null,
          minutes: stats.games?.minutes ?? null,
          goals: stats.goals?.total ?? null,
          assists: stats.goals?.assists ?? null,
          shots: stats.shots?.total ?? null,
          shotsOnTarget: stats.shots?.on ?? null,
          passAccuracy: stats.passes?.accuracy ?? null,
          tackles: stats.tackles?.total ?? null,
          saves: stats.goals?.saves ?? null,
          yellowCards: stats.cards?.yellow ?? null,
          redCards: stats.cards?.red ?? null,
          rating: stats.games?.rating ?? null,
        },
        partial: true,
      });
    }
  }
  for (const lineup of Array.isArray(details.lineups) ? details.lineups : []) {
    const teamId = String(lineup.team?.id || "");
    const teamName = safeText(lineup.team?.name, "");
    for (const entry of Array.isArray(lineup.startXI) ? lineup.startXI : []) {
      const player = entry.player || entry;
      const id = String(player.id || "");
      if (!id) continue;
      if (!players.has(id)) players.set(id, {
        id: `football-player-${id}`, providerPlayerId: id, providerTeamId: teamId,
        name: safeText(player.name, "Unknown player"), sport: "Football", teamName,
        role: safeText(player.position, ""), image: "", stats: {}, partial: true,
      });
    }
  }
  return [...players.values()];
}

export { footballFixture, cricketMatch, f1Match };