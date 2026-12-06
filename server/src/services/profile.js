// A user's profile is assembled from several collections:
// users (name, sports, teams, countries, replay), user_followed_matches,
// user_favourite_players and match_visits.

export async function getProfile(repo, userId) {
  const [user, matches, players, visited] = await Promise.all([
    repo.getUser(userId),
    repo.listFollowedMatches(userId),
    repo.listFavouritePlayers(userId),
    repo.listVisits(userId),
  ]);
  return {
    name: user?.name ?? "Guest",
    sports: user?.favourite_sports ?? [],
    teams: user?.favourite_teams ?? [],
    countries: user?.favourite_countries ?? [],
    preferencesComplete: user?.preferences_complete === true,
    matches,
    players,
    visited,
    replay: user?.replay_step ?? 0,
  };
}

/** Apply a validated preferences patch. */
export async function updatePreferences(repo, userId, patch) {
  const fields = {};
  if (patch.name !== undefined) fields.name = patch.name;
  if (patch.sports !== undefined) fields.favourite_sports = patch.sports;
  if (patch.teams !== undefined) fields.favourite_teams = patch.teams;
  if (patch.countries !== undefined) fields.favourite_countries = patch.countries;
  if (patch.preferencesComplete !== undefined) fields.preferences_complete = patch.preferencesComplete;
  if (Object.keys(fields).length) await repo.updateUser(userId, fields);
  if (patch.matches !== undefined) await repo.replaceFollowedMatches(userId, patch.matches);
  if (patch.players !== undefined) await repo.replaceFavouritePlayers(userId, patch.players);
}

export async function setReplay(repo, userId, step) {
  await repo.updateUser(userId, { replay_step: step });
  if (step === 0) await repo.clearVisits(userId);
}
