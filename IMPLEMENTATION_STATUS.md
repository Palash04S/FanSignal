# FanSignal Implementation Status

## Verified
- Live football fixture ingestion and MongoDB isolation.
- Canonical team names and generated abbreviations in place of internal fixture identifiers.
- Stable football event normalization for goals, cards, substitutions, penalties and VAR text.
- Archived Formula 1 race-control and pit-stop timelines loaded from OpenF1; API-Sports race classifications show finishing positions and points.
- Event deduplication and on-demand match detail caching.
- Deterministic Smart Signal factors and Priority formula.
- Match timeline loading, empty and provider-error states.
- Live What If Lab match/scenario selector and 10,000-iteration Monte Carlo endpoint.
- Match Assistant grounded endpoint, factual fallback answers and actionable AI-provider errors.
- Catch Me Up snapshots live event IDs at match visits and includes later provider events.
- Player extraction from fixture lineups with cached squad fallback; football profiles load season statistics on demand.
- Formula 1 driver directory from API-Sports rankings and cached CricAPI cricket player search/profile endpoints.
- Email/password accounts with scrypt password hashes, HttpOnly sessions and persistent cross-device preferences.
- Preference onboarding for sports, teams, players and available match regions; followed and relevant matches are prioritised.
- Player profiles show available season statistics and form without fabricating missing live data.
- Live/demo footer labels and AI status endpoints.
- Backend test suite and frontend production build.

## Partially Implemented
- Match Replay: UI exists, but actual chronological snapshot replay still needs dedicated snapshot ingestion.
- Match momentum: provider statistics are fetched on demand, but timestamped chart snapshots are not persisted yet.
- Player comparison: page exists, but compatible-season filtering and Gemini interpretation need provider-complete stats.
- Player coverage varies by provider: cricket player profiles require name search, and free-feed profile statistics may be partial.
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
