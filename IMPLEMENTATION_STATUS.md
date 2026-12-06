# FanSignal Implementation Status

## Verified
- Live football fixture ingestion and MongoDB isolation.
- Canonical team names and generated abbreviations in place of internal fixture identifiers.
- Stable football event normalization for goals, cards, substitutions, penalties and VAR text.
- Event deduplication and on-demand match detail caching.
- Deterministic Smart Signal factors and Priority formula.
- Match timeline loading, empty and provider-error states.
- Live What If Lab match/scenario selector and 10,000-iteration Monte Carlo endpoint.
- Match Assistant grounded endpoint, response caching and rule-based fallback.
- Catch Me Up factual events and Gemini context preparation.
- Partial player extraction from fixture players and lineups.
- Cached on-demand team squad loading via `GET /api/teams/:id/squad`.
- Email/password accounts with scrypt password hashes, HttpOnly sessions and persistent cross-device preferences.
- Preference onboarding for sports, teams, players and available match regions; followed and relevant matches are prioritised.
- Player profiles show available statistics and form without fabricating missing live data.
- Live/demo footer labels and AI status endpoints.
- Backend test suite and frontend production build.

## Partially Implemented
- Match Replay: UI exists, but actual chronological snapshot replay still needs dedicated snapshot ingestion.
- Match momentum: provider statistics are fetched on demand, but timestamped chart snapshots are not persisted yet.
- Player comparison: page exists, but compatible-season filtering and Gemini interpretation need provider-complete stats.
- Squad loading: extraction works from match details, but dedicated `/players/squads` on-demand loading is not implemented.
- Account recovery and email verification are not implemented.
- Historical What If reconstruction: supports a selected minute, but full pre-event score reconstruction needs richer timeline inputs.
- Provider quota accounting: cache and concurrent request deduplication exist; no daily provider_usage collection accounting yet.

## Provider Limitations
- Cricket features depend on CRICAPI_KEY or SPORTMONKS_TOKEN.
- Formula 1 remains a configurable historical 2024 archive when the free plan restricts current seasons.
- Missing lineups, player photos or statistics are reported as unavailable or partial.
- Gemini availability requires GEMINI_API_KEY and account/model access.

## Main Endpoints
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/options`
- `GET /api/matches/:id/details`
- `POST /api/matches/:id/simulate`
- `POST /api/matches/:id/chat`
- `GET /api/ai/status`
- `POST /api/ai/verify`
- `GET /api/teams/:id/squad`

## Verification
- Backend: `npm test`
- Frontend: `npm run build`
