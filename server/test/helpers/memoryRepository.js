// Test double with the same interface as MongoRepository. It lets the API
// tests run without a database server. It is not used by the application.

export class MemoryRepository {
  constructor() {
    this.catalog = null;
    this.users = new Map();
    this.accountsByEmail = new Map();
    this.accountsByUserId = new Map();
    this.authSessions = new Map();
    this.links = { matches: [], players: [] };
    this.visits = [];
    this.scenarios = [];
    this.recaps = [];
    this.ai = [];
    this.cache = new Map();
  }
  async ping() {
    return true;
  }
  async close() {}
  async replaceLiveMatchPlayers(matchId, players) {
    if (!this.catalog.players) this.catalog.players = [];
    for (const player of players) {
      const team = (this.catalog.teams || []).find((t) => t.providerTeamId === player.providerTeamId);
      const normalized = {
        id: player.id,
        name: player.name,
        sport: player.sport,
        teamCode: team?.short || player.teamName,
        providerTeamId: player.providerTeamId,
        teamName: player.teamName,
        country: player.country || null,
        role: player.role,
        stats: player.stats,
        form: [],
        image: player.image,
        partial: player.partial !== false,
        isDemo: false,
      };
      this.catalog.players = this.catalog.players.filter((p) => p.id !== normalized.id);
      this.catalog.players.push(normalized);
    }
  }
  async replaceLiveMatchEvents(matchId, events, source = "API-Football") {
    if (!this.catalog.events) this.catalog.events = [];
    this.catalog.events = [...(this.catalog.events || []).filter((event) => event.match !== matchId), ...events.map((event) => ({
      id: event.id,
      match: event.match,
      clock: event.clock,
      offset: event.offset,
      title: event.title,
      body: event.body,
      why: event.why,
      kind: event.kind,
      player: null,
      severity: event.severity,
      impact: event.impact,
      replayStep: 0,
      providerPayload: event.providerPayload || null,
      dataSource: source,
      isDemo: false,
    }))];
  }
  async ensureIndexes() {}
  async seedCatalog(catalog) {
    this.catalog = structuredClone(catalog);
  }
  async loadCatalog(mode = "all") {
    const catalog = structuredClone(this.catalog);
    if (mode === "all") return catalog;
    if (mode === "demo") return structuredClone(catalog._demo || catalog);
    return {
      teams: catalog.teams || [],
      matches: (catalog.matches || []).filter((match) => match.isDemo === false),
      players: catalog.players || [],
      events: catalog.events || [],
      scenarios: catalog.scenarios || [],
    };
  }
  async replaceLiveCatalog(catalog) {
    const existingDemo = this.catalog?.matches ? {
      teams: this.catalog.teams || [],
      matches: this.catalog.matches || [],
      players: this.catalog.players || [],
      events: this.catalog.events || [],
      scenarios: this.catalog.scenarios || [],
    } : { teams: [], matches: [], players: [], events: [], scenarios: [] };
    const liveEvents = this.catalog?.events?.filter((event) => event.isDemo === false) || [];
    const retainedPlayers = this.catalog?.players?.filter((player) =>
      player.isDemo === false && !catalog.players.some((incoming) => incoming.sport === player.sport),
    ) || [];
    const livePlayers = [
      ...retainedPlayers,
      ...catalog.players.map((player) => ({ ...player, isDemo: false })),
    ];
    this.catalog = {
      teams: catalog.teams,
      matches: catalog.matches.map((m) => ({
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
        teamCodes: m.team_codes,
        lastUpdated: m.last_updated,
        isDemo: false,
        isLive: true,
        historical: m.historical,
      })),
      players: livePlayers,
      events: liveEvents,
      scenarios: [],
      _demo: existingDemo,
    };
  }
  async getUser(id) {
    return this.users.get(id) ?? null;
  }
  async createAccount({ userId, email, passwordHash }) {
    if (this.accountsByEmail.has(email)) {
      const error = new Error("duplicate account email");
      error.code = 11000;
      throw error;
    }
    const account = { user_id: userId, email, password_hash: passwordHash };
    this.accountsByEmail.set(email, account);
    this.accountsByUserId.set(userId, account);
  }
  async findAccountByEmail(email) {
    return this.accountsByEmail.get(email) ?? null;
  }
  async findAccountByUserId(userId) {
    return this.accountsByUserId.get(userId) ?? null;
  }
  async deleteAccount(userId) {
    const account = this.accountsByUserId.get(userId);
    if (!account) return;
    this.accountsByEmail.delete(account.email);
    this.accountsByUserId.delete(userId);
  }
  async createAuthSession({ tokenHash, userId, expiresAt }) {
    this.authSessions.set(tokenHash, { user_id: userId, expires_at: expiresAt });
  }
  async findAuthSession(tokenHash) {
    const session = this.authSessions.get(tokenHash);
    return session && session.expires_at > new Date() ? session : null;
  }
  async deleteAuthSession(tokenHash) {
    this.authSessions.delete(tokenHash);
  }
  async updateUser(id, fields) {
    this.users.set(id, { ...(this.users.get(id) || {}), ...structuredClone(fields) });
  }
  #list(kind, id) {
    return this.links[kind].filter((l) => l.user === id).sort((a, b) => a.at - b.at).map((l) => l.ref);
  }
  #replace(kind, id, refs) {
    const base = Date.now();
    this.links[kind] = this.links[kind].filter((l) => l.user !== id || refs.includes(l.ref));
    refs.forEach((ref, i) => {
      if (!this.links[kind].some((l) => l.user === id && l.ref === ref)) {
        this.links[kind].push({ user: id, ref, at: base + i });
      }
    });
  }
  async listFollowedMatches(id) {
    return this.#list("matches", id);
  }
  async replaceFollowedMatches(id, refs) {
    this.#replace("matches", id, refs);
  }
  async listFavouritePlayers(id) {
    return this.#list("players", id);
  }
  async replaceFavouritePlayers(id, refs) {
    this.#replace("players", id, refs);
  }
  async listVisits(id) {
    return Object.fromEntries(
      this.visits.filter((v) => v.user === id).map((v) => [v.match, {
        replay: v.replay,
        at: v.at.toISOString(),
        eventIds: v.eventIds || [],
      }]),
    );
  }
  async upsertVisit(id, match, replay, at, eventIds = []) {
    this.visits = this.visits.filter((v) => !(v.user === id && v.match === match));
    this.visits.push({ user: id, match, replay, at, eventIds });
  }
  async clearVisits(id) {
    this.visits = this.visits.filter((v) => v.user !== id);
  }
  async insertScenarioRun(doc) {
    this.scenarios.push(structuredClone(doc));
  }
  async listScenarioRuns(id) {
    return this.scenarios.filter((s) => s.user_id === id).reverse();
  }
  async insertRecap(doc) {
    this.recaps.push(structuredClone(doc));
  }
  async listRecaps(id) {
    return this.recaps.filter((s) => s.user_id === id).reverse();
  }
  async insertAiInteraction(doc) {
    this.ai.push(structuredClone(doc));
  }
  async findCachedAi(type, id, key, provider) {
    return (
      [...this.ai]
        .reverse()
        .find((a) => a.context_type === type && a.context_id === id && a.facts_key === key && a.provider === provider && a.ok) ??
      null
    );
  }
  async getProviderCache(kind) {
    const row = this.cache.get(kind);
    return row && row.expires > Date.now() ? row.payload : null;
  }
  async getProviderCacheAny(kind) {
    const row = this.cache.get(kind);
    return row ? { ...row.payload, stale: row.expires <= Date.now() } : null;
  }
  async setProviderCache(kind, payload, ttl) {
    this.cache.set(kind, { payload, expires: Date.now() + ttl * 1000 });
  }
}
