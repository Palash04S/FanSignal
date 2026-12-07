import { MongoClient } from "mongodb";

/** Collection names, in one place. */
export const C = {
  users: "users",
  accounts: "user_accounts",
  sessions: "user_sessions",
  teams: "teams",
  matches: "matches",
  players: "players",
  events: "match_events",
  scenarioTemplates: "scenario_templates",
  followedMatches: "user_followed_matches",
  favouritePlayers: "user_favourite_players",
  visits: "match_visits",
  scenarios: "scenarios",
  recaps: "recaps",
  ai: "ai_interactions",
  providerCache: "provider_cache",
};

const INDEXES = {
  [C.accounts]: [{ key: { email: 1 }, unique: true }],
  [C.sessions]: [{ key: { expires_at: 1 }, expireAfterSeconds: 0 }],
  [C.teams]: [{ key: { sport: 1, order: 1 } }],
  [C.matches]: [
    { key: { provider_match_id: 1, sport: 1 }, unique: true },
    { key: { sport: 1, status: 1 } },
    { key: { status: 1, day: 1 } },
    { key: { team_codes: 1 } },
  ],
  [C.players]: [
    { key: { provider_player_id: 1, sport: 1 }, unique: true },
    { key: { sport: 1, team_code: 1 } },
  ],
  [C.events]: [
    { key: { provider_event_id: 1 }, unique: true },
    { key: { match_id: 1, offset: 1 } },
    { key: { player_id: 1 } },
    { key: { replay_step: 1 } },
  ],
  [C.scenarioTemplates]: [{ key: { match_id: 1 } }, { key: { event_id: 1 } }],
  [C.followedMatches]: [
    { key: { user_id: 1, match_id: 1 }, unique: true },
    { key: { user_id: 1, followed_at: 1 } },
  ],
  [C.favouritePlayers]: [
    { key: { user_id: 1, player_id: 1 }, unique: true },
    { key: { user_id: 1, followed_at: 1 } },
  ],
  [C.visits]: [{ key: { user_id: 1, match_id: 1 }, unique: true }],
  [C.scenarios]: [{ key: { user_id: 1, created_at: -1 } }, { key: { match_id: 1 } }],
  [C.recaps]: [{ key: { user_id: 1, created_at: -1 } }],
  [C.ai]: [
    { key: { context_type: 1, context_id: 1, facts_key: 1, created_at: -1 } },
    { key: { user_id: 1, created_at: -1 } },
  ],
  // TTL: MongoDB removes provider cache entries once `expires_at` has passed.
  [C.providerCache]: [{ key: { expires_at: 1 }, expireAfterSeconds: 0 }],
};

const strip = ({ _id, ...rest }) => rest;

/**
 * The MongoDB data layer. Every route goes through this object, so the HTTP
 * layer never touches collections directly.
 */
export class MongoRepository {
  constructor(uri, dbName) {
    if (!uri) throw new Error("MONGODB_URI is not set. See server/.env.example.");
    this.client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8000,
      appName: "fansignal",
    });
    this.dbName = dbName;
  }

  async connect() {
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    await this.ping();
    return this;
  }

  col(name) {
    return this.db.collection(name);
  }

  async ping() {
    await this.db.command({ ping: 1 });
    return true;
  }

  async close() {
    await this.client.close();
  }

  async ensureIndexes() {
    for (const [name, specs] of Object.entries(INDEXES)) {
      for (const { key, ...options } of specs) {
        await this.col(name).createIndex(key, options);
      }
    }
  }

  // ---------- Catalogue (teams, matches, players, events, scenarios) ----------

  /** Upsert the demo catalogue and remove demo documents that no longer exist. */
  async seedCatalog(catalog) {
    const now = new Date();
    const demo = { is_demo: true, data_source: "demo", last_updated: now };
    const docs = {
      [C.teams]: catalog.teams.map((t, order) => ({ _id: t.short, ...t, order, ...demo })),
      [C.matches]: catalog.matches.map((m, order) => ({
        _id: m.id,
        provider_match_id: m.id,
        sport: m.sport,
        league: m.league,
        region: m.region,
        teams: m.teams,
        team_codes: m.teamCodes,
        scores: m.scores,
        status: m.status,
        clock: m.clock,
        venue: m.venue,
        day: m.day,
        is_live: m.status === "Live",
        order,
        ...demo,
      })),
      [C.players]: catalog.players.map((p, order) => ({
        _id: p.id,
        provider_player_id: p.id,
        name: p.name,
        sport: p.sport,
        team_code: p.teamCode,
        role: p.role,
        stats: p.stats,
        form: p.form,
        order,
        ...demo,
      })),
      [C.events]: catalog.events.map((e, order) => ({
        _id: e.id,
        provider_event_id: e.id,
        match_id: e.match,
        clock: e.clock,
        offset: e.offset,
        title: e.title,
        body: e.body,
        why: e.why,
        kind: e.kind,
        player_id: e.player,
        severity: e.severity,
        impact: e.impact,
        replay_step: e.replayStep || 0,
        match_patch: e.matchPatch || null,
        order,
        ...demo,
      })),
      [C.scenarioTemplates]: catalog.scenarios.map((s, order) => ({
        _id: s.id,
        match_id: s.match,
        event_id: s.event,
        question: s.question,
        field: s.field,
        before: s.before,
        delta: s.delta,
        unit: s.unit,
        analysis: s.analysis,
        limit: s.limit,
        order,
        ...demo,
      })),
    };
    for (const [name, list] of Object.entries(docs)) {
      if (list.length) {
        await this.col(name).bulkWrite(
          list.map((doc) => ({
            replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
          })),
          { ordered: false },
        );
      }
      await this.col(name).deleteMany({ is_demo: true, _id: { $nin: list.map((d) => d._id) } });
    }
  }

  /** Replace only provider-backed live records, preserving demo data and user collections. */
  async replaceLiveCatalog(catalog) {
    const now = new Date();
    const canonicalTeams = new Map();
    for (const team of catalog.teams) {
      const key = team.providerTeamId ? `${team.sport}:${team.providerTeamId}` : `${team.sport}:${team.name}`;
      if (!canonicalTeams.has(key)) canonicalTeams.set(key, team);
    }
    const liveTeams = [...canonicalTeams.values()].map((t, order) => ({
      _id: t.providerTeamId ? `team-${t.sport.toLowerCase()}-${t.providerTeamId}` : `team-${t.sport.toLowerCase()}-${t.short}`,
      ...t, order, is_demo: false, data_source: "provider", last_updated: now,
    }));
    const liveMatches = catalog.matches.map((m, order) => ({
      _id: m.id,
      ...m,
      team_codes: m.team_codes,
      order,
      is_demo: false,
      last_updated: m.last_updated || now,
    }));
    const docs = { [C.teams]: liveTeams, [C.matches]: liveMatches,
      [C.players]: catalog.players.map((p, order) => ({
        _id: p.id,
        provider_player_id: p.providerPlayerId || p.id,
        provider_team_id: p.providerTeamId || null,
        name: p.name,
        sport: p.sport,
        team_code: p.teamCode || "",
        team_name: p.teamName || "",
        country: p.country || null,
        role: p.role || "",
        image: p.image || null,
        stats: p.stats || {},
        form: p.form || [],
        partial: p.partial !== false,
        order,
        is_demo: false,
        data_source: "provider",
        last_updated: now,
      })),
      [C.events]: catalog.events.map((e, order) => ({ _id: e.id, ...e, order, is_demo: false, last_updated: now })) };

    for (const [name, list] of Object.entries(docs)) {
      if (name === C.teams) {
        await this.col(name).deleteMany({ is_demo: false });
      } else if (name === C.matches) {
        await this.col(name).deleteMany({ is_demo: false });
      } else if (name === C.events) {
        // Events are owned by on-demand fixture detail refreshes.
      } else if (name === C.players && !list.length) {
        // Player records are loaded on demand; an empty catalogue must not erase them.
      } else if (name === C.players) {
        const sports = [...new Set(list.map((player) => player.sport).filter(Boolean))];
        if (sports.length) await this.col(name).deleteMany({ is_demo: false, sport: { $in: sports } });
      } else {
        await this.col(name).deleteMany({ is_demo: false });
      }
      if (name !== C.events && !(name === C.players && !list.length) && list.length) {
        await this.col(name).bulkWrite(list.map((doc) => ({
          replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
        })), { ordered: false });
      }
    }
  }

  async replaceLiveMatchPlayers(matchId, players) {
    if (!players.length) return;
    const teamRows = await this.col(C.teams).find({ is_demo: false }).toArray();
    const teamsByProviderId = new Map(teamRows.map((team) => [String(team.providerTeamId || ""), team]));
    const existingRows = await this.col(C.players)
      .find({ _id: { $in: players.map((player) => player.id) } })
      .toArray();
    const existingById = new Map(existingRows.map((player) => [player._id, player]));
    await this.col(C.players).bulkWrite(players.map((player, order) => {
      const team = teamsByProviderId.get(String(player.providerTeamId || ""));
      const existing = existingById.get(player.id);
      const teamCode = team?.short || player.teamName;
      return { replaceOne: {
        filter: { _id: player.id },
        replacement: {
          _id: player.id,
          provider_player_id: player.providerPlayerId,
          provider_team_id: player.providerTeamId,
          name: player.name,
          sport: player.sport,
          team_code: teamCode,
          team_name: player.teamName,
          country: player.country || existing?.country || null,
          role: player.role || existing?.role || "",
          image: player.image || existing?.image || null,
          stats: { ...(existing?.stats || {}), ...(player.stats || {}) },
          form: existing?.form || [],
          partial: player.partial !== false,
          order,
          is_demo: false,
          data_source: "API-Football",
          last_updated: new Date(),
        },
        upsert: true,
      }};
    }), { ordered: false });
  }

  async replaceLiveMatchEvents(matchId, events, source = "API-Football") {
    await this.col(C.events).deleteMany({ is_demo: false, match_id: matchId });
    if (!events.length) return;
    await this.col(C.events).bulkWrite(events.map((event, order) => {
      const providerEventId = event.providerPayload?.corrected
        ? `${event.id}:corrected:${event.providerPayload.detail}`
        : event.id;
      return { replaceOne: {
        filter: { _id: providerEventId },
        replacement: {
          _id: providerEventId,
          provider_event_id: providerEventId,
          match_id: event.match,
          clock: event.clock,
          offset: event.offset,
          title: event.title,
          body: event.body,
          why: event.why,
          kind: event.kind,
          player_id: event.player,
          severity: event.severity,
          impact: event.impact,
          replay_step: 0,
          match_patch: null,
          provider_payload: event.providerPayload || null,
          order,
          is_demo: false,
          data_source: source,
          last_updated: new Date(),
        },
        upsert: true,
      }};
    }), { ordered: false });
  }


  /** Read the catalogue back in the shape the services work with. */
  async loadCatalog(mode = "all") {
    /** @type {import("mongodb").FindOptions} */
    const byOrder = { sort: { order: 1 } };
    const filter = mode === "live" ? { is_demo: false } : mode === "demo" ? { is_demo: true } : {};
    const [teams, matches, players, events, scenarios] = await Promise.all([
      this.col(C.teams).find(filter, byOrder).toArray(),
      this.col(C.matches).find(filter, byOrder).toArray(),
      this.col(C.players).find(filter, byOrder).toArray(),
      this.col(C.events).find(filter, byOrder).toArray(),
      this.col(C.scenarioTemplates).find(filter, byOrder).toArray(),
    ]);
    return {
      teams: teams.map((t) => ({
        name: t.name, short: t.short, image: t.image, colour: t.colour,
        sport: t.sport, competition: t.competition, providerTeamId: t.providerTeamId || null,
      })),
      matches: matches.map((m) => ({
        id: m._id, sport: m.sport, league: m.league, region: m.region, teams: m.teams,
        scores: m.scores, status: m.status, clock: m.clock, venue: m.venue, day: m.day,
        teamCodes: m.team_codes, lastUpdated: m.last_updated, isDemo: m.is_demo,
        historical: m.historical || false, dataSource: m.data_source || null,
      })),
      players: players.map((p) => ({
        id: p._id, name: p.name, sport: p.sport, teamCode: p.team_code || p.teamCode,
        providerPlayerId: p.provider_player_id || p.providerPlayerId || p._id,
        providerTeamId: p.provider_team_id || p.providerTeamId || null,
        country: p.country || null,
        role: p.role, stats: p.stats, form: p.form, teamName: p.team_name || p.teamName || null,
        image: p.image || null, partial: p.partial || false,
      })),
      events: events.map((e) => ({
        id: e._id, match: e.match_id, clock: e.clock, offset: e.offset, title: e.title,
        body: e.body, why: e.why, kind: e.kind, player: e.player_id ?? null,
        severity: e.severity, impact: e.impact, replayStep: e.replay_step || 0,
        matchPatch: e.match_patch || null, providerPayload: e.provider_payload || null,
      })),
      scenarios: scenarios.map((s) => ({
        id: s._id, match: s.match_id, event: s.event_id, question: s.question, field: s.field,
        before: s.before, delta: s.delta, unit: s.unit, analysis: s.analysis, limit: s.limit,
      })),
    };
  }

  // ---------- Users and personalisation ----------

  async getUser(userId) {
    return this.col(C.users).findOne({ _id: userId });
  }

  async createAccount({ userId, email, passwordHash }) {
    await this.col(C.accounts).insertOne({
      _id: userId, user_id: userId, email, password_hash: passwordHash, created_at: new Date(),
    });
  }

  findAccountByEmail(email) {
    return this.col(C.accounts).findOne({ email });
  }

  findAccountByUserId(userId) {
    return this.col(C.accounts).findOne({ user_id: userId });
  }

  deleteAccount(userId) {
    return this.col(C.accounts).deleteOne({ user_id: userId });
  }

  async createAuthSession({ tokenHash, userId, expiresAt }) {
    await this.col(C.sessions).insertOne({
      _id: tokenHash, user_id: userId, expires_at: expiresAt, created_at: new Date(),
    });
  }

  findAuthSession(tokenHash) {
    return this.col(C.sessions).findOne({ _id: tokenHash, expires_at: { $gt: new Date() } });
  }

  deleteAuthSession(tokenHash) {
    return this.col(C.sessions).deleteOne({ _id: tokenHash });
  }

  async updateUser(userId, fields) {
    const now = new Date();
    await this.col(C.users).updateOne(
      { _id: userId },
      { $set: { ...fields, updated_at: now }, $setOnInsert: { created_at: now } },
      { upsert: true },
    );
  }

  async #listLinks(name, field, userId) {
    const rows = await this.col(name)
      .find({ user_id: userId }, { sort: { followed_at: 1, _id: 1 }, projection: { [field]: 1 } })
      .toArray();
    return rows.map((r) => r[field]);
  }

  async #replaceLinks(name, field, userId, ids) {
    await this.col(name).deleteMany({ user_id: userId, [field]: { $nin: ids } });
    if (!ids.length) return;
    const base = Date.now();
    await this.col(name).bulkWrite(
      ids.map((id, i) => ({
        updateOne: {
          filter: { user_id: userId, [field]: id },
          // Existing follows keep their timestamp; new ones keep the order given.
          update: { $setOnInsert: { followed_at: new Date(base + i) } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  listFollowedMatches(userId) {
    return this.#listLinks(C.followedMatches, "match_id", userId);
  }
  replaceFollowedMatches(userId, ids) {
    return this.#replaceLinks(C.followedMatches, "match_id", userId, ids);
  }
  listFavouritePlayers(userId) {
    return this.#listLinks(C.favouritePlayers, "player_id", userId);
  }
  replaceFavouritePlayers(userId, ids) {
    return this.#replaceLinks(C.favouritePlayers, "player_id", userId, ids);
  }

  async listVisits(userId) {
    const rows = await this.col(C.visits).find({ user_id: userId }).toArray();
    return Object.fromEntries(
      rows.map((r) => [r.match_id, {
        replay: r.replay_step,
        at: r.viewed_at.toISOString(),
        eventIds: r.event_ids || [],
      }]),
    );
  }

  async upsertVisit(userId, matchId, replayStep, at, eventIds = []) {
    await this.col(C.visits).updateOne(
      { user_id: userId, match_id: matchId },
      { $set: { replay_step: replayStep, viewed_at: at, event_ids: eventIds } },
      { upsert: true },
    );
  }

  async clearVisits(userId) {
    await this.col(C.visits).deleteMany({ user_id: userId });
  }

  // ---------- Scenario runs, recaps and AI interactions ----------

  async insertScenarioRun(doc) {
    await this.col(C.scenarios).insertOne({ ...doc });
  }

  async listScenarioRuns(userId, limit = 20) {
    const rows = await this.col(C.scenarios)
      .find({ user_id: userId }, { sort: { created_at: -1 }, limit })
      .toArray();
    return rows.map(strip);
  }

  async insertRecap(doc) {
    await this.col(C.recaps).insertOne({ ...doc });
  }

  async listRecaps(userId, limit = 20) {
    const rows = await this.col(C.recaps)
      .find({ user_id: userId }, { sort: { created_at: -1 }, limit })
      .toArray();
    return rows.map(strip);
  }

  async insertAiInteraction(doc) {
    await this.col(C.ai).insertOne({ ...doc });
  }

  async findCachedAi(contextType, contextId, factsKey, provider) {
    return this.col(C.ai).findOne(
      { context_type: contextType, context_id: contextId, facts_key: factsKey, provider, ok: true },
      { sort: { created_at: -1 } },
    );
  }

  // ---------- Provider cache ----------

  async getProviderCache(kind) {
    const row = await this.col(C.providerCache).findOne({ _id: kind, expires_at: { $gt: new Date() } });
    return row ? row.payload : null;
  }

  async getProviderCacheAny(kind) {
    const row = await this.col(C.providerCache).findOne({ _id: kind });
    return row ? { ...row.payload, fetchedAt: row.fetched_at?.toISOString?.() || null, stale: row.expires_at <= new Date() } : null;
  }

  async setProviderCache(kind, payload, ttlSeconds) {
    const now = new Date();
    await this.col(C.providerCache).replaceOne(
      { _id: kind },
      { payload, fetched_at: now, expires_at: new Date(now.getTime() + ttlSeconds * 1000) },
      { upsert: true },
    );
  }
}
