# FanSignal

**Never miss what matters. Explore what could have been.**

[Live app](https://fansignal.onrender.com/)

FanSignal is a multi-sport match companion for football, cricket and Formula 1. It helps fans focus on the moments that shape a match, understand why those moments matter, catch up after stepping away, and explore alternative outcomes.

## The fan problem

Following sport can mean jumping between scoreboards, timelines, statistics and commentary. Important moments get buried in a stream of updates, and a fan who joins late has to piece together what happened. Even when a key event is easy to spot, its impact on the match is not always clear.

## The FanSignal solution

FanSignal brings those tasks into one match centre:

- **Smart Signals** rank important events using their severity, match impact, relevance to the fan and recency.
- **Why It Matters** explains an event in context using the available match facts.
- **Catch Me Up** summarizes important events since the fan last viewed a match, or across the match.
- **What If Lab** simulates supported alternative outcomes without changing the real match or score.
- **Match Assistant** answers match-specific questions using retrieved match context.
- **Personalized discovery** uses favourite sports, teams, players, regions and followed matches to prioritize relevant matches and signals.

## What makes FanSignal different

FanSignal is designed around **signal, context and exploration**, rather than simply showing another live score. It combines personalized event ranking, factual explanations, missed-moment recaps and transparent hypothetical simulations in one experience. Its intelligence is designed to be useful without pretending to know more than the data supports: rankings and simulations are calculated by the application, AI explanations are grounded in structured facts and validated, and rule-based explanations remain available when an AI provider is not configured or a response cannot be used.

## Who it is for

FanSignal is for fans who follow one or more sports and want a faster way to understand a match: live viewers who need the key moments, people returning after missing part of the action, and curious fans who want to explore how a different event might have changed the outcome.

## Product experience

1. **Find a match:** browse the multi-sport dashboard and prioritize matches based on your interests.
2. **Follow the story:** review the scorecard, event timeline and ranked Smart Signals.
3. **Understand the moment:** open an event for its factual context and, when configured, an AI-assisted explanation.
4. **Catch up:** view the important moments released since your last visit or recap the match.
5. **Explore a counterfactual:** choose a supported What If scenario and review the calculated hypothetical result separately from the actual match.
6. **Make it yours:** sign in, set favourite sports, teams, players and regions, and follow matches across devices.

The bundled matchday is **fictional demo data**. Scores and player statistics are illustrative and labelled as such. Live provider-backed data is kept separate from demo records; availability depends on provider coverage and configured credentials.

## At a glance

| Part | Folder | Stack |
| --- | --- | --- |
| Frontend | `web/` | React 19, TypeScript, Vite, Tailwind, React Router, Recharts, Lucide |
| Backend | `server/` | Node.js, Express 5, official MongoDB Node.js driver |
| Database | MongoDB (Atlas or local) | 15 collections with indexes, including TTL indexes |

## Documentation map

- [Quick start](#1-prerequisites): requirements, MongoDB, configuration and run commands.
- [Try the product](#6-try-the-demo-journey): walkthrough of the main fan experience.
- [AI and data behavior](#how-the-ai-explanation-stays-grounded): grounding, validation and fallbacks.
- [Configuration](#7-configuration-serverenv): AI providers, sports data providers and runtime settings.
- [Architecture and API](#8-data-model-mongodb): persistence, intelligence pipeline and endpoints.
- [Tests](#11-tests), [deployment](#12-deployment) and [project structure](#13-project-structure).

---

## 1. Prerequisites

- **Node.js 20.19 or newer** (check with `node -v`). The MongoDB driver requires it.
- **A MongoDB database**, either:
  - **MongoDB Atlas** (free M0 cluster), recommended, or
  - **local MongoDB** (Docker or MongoDB Community Server).

## 2. Set up MongoDB

### Option A: MongoDB Atlas (recommended)

1. Create a free account at https://www.mongodb.com/cloud/atlas and create a free cluster.
2. **Database Access** → add a database user with a username and password.
3. **Network Access** → add your current IP address. For a quick demo you can allow `0.0.0.0/0`, but remove that afterwards.
4. **Connect** → **Drivers** → copy the connection string. It looks like
   `mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`
5. Replace `<password>` with your user's password. If the password contains special characters such as `@`, `:` or `/`, URL-encode them.

### Option B: Local MongoDB with Docker

```sh
docker compose up -d
```

This starts MongoDB 7 on `mongodb://127.0.0.1:27017` with a persistent volume.

### Option C: Local MongoDB Community Server

Install it from https://www.mongodb.com/try/download/community and start the service. The connection string is `mongodb://127.0.0.1:27017`.

## 3. Configure the backend

```sh
cd server
cp .env.example .env        # Windows (PowerShell): copy .env.example .env
```

Open `server/.env` and set `MONGODB_URI` to your connection string. Leave everything else as it is for the first run.

## 4. Install, build and run

From the project root:

```sh
npm run setup      # installs server/ and web/ dependencies
npm run build      # builds the React app into web/dist
npm start          # starts the API and serves the app
```

Open **http://localhost:3000**.

On startup the server connects to MongoDB, creates all indexes and seeds the demo matchday. Seeding is idempotent, so restarting is safe and user data is never touched. A successful start looks like this:

```
[fansignal] Connected to MongoDB database "fansignal"
[fansignal] Demo catalogue seeded: { teams: 36, matches: 16, players: 82, events: 18, scenarios: 6 }
[fansignal] Why It Matters: rule-based (no AI key set)
[fansignal] Open http://localhost:3000
```

To seed without starting the server, run `npm run seed`.

### Troubleshooting

| Message | Fix |
| --- | --- |
| `MONGODB_URI is not set` | Create `server/.env` from `.env.example` (step 3). |
| `Could not connect to MongoDB` with Atlas | Add your IP in Atlas **Network Access**, and check the user name and password in the URI. |
| `Could not connect to MongoDB … ECONNREFUSED 127.0.0.1:27017` | Local MongoDB is not running. Start Docker (`docker compose up -d`) or the MongoDB service. |
| The page says "FanSignal API is running. Build the frontend…" | Run `npm run build`, then restart. |
| `EADDRINUSE` | Port 3000 is busy. Set `PORT=3001` in `server/.env`. |

## 5. Develop with hot reload

The Vite dev server proxies `/api` to port **3000** (see `web/vite.config.ts`), matching the API's default port.

1. In `server/.env`, set `PORT=3000` if it is already set to a different port.
2. Terminal 1: `npm run dev:api` (restarts the API when server files change).
3. Terminal 2: `npm run dev:web`, then open the URL Vite prints (usually http://localhost:5173).

## 6. Try the demo journey

1. **Match Centre**: open the Arsenal vs Chelsea scorecard and follow it with the star.
2. **Smart Signals**: open the Saka goal and read **Why it matters**. Open the player profile and compare him with another footballer.
3. **What If Lab**: explore the alternative shot outcome, the dropped catch or the earlier pit stop. The backend calculates the hypothetical value and stores it separately. The actual match is never changed.
4. **Profile & settings** (avatar): update favourite sports, teams, players and countries/regions. Then click **Play next event**, or auto-play the three scripted events every 15 seconds.
5. **Catch Me Up**: choose **Since last visit** to see only the important moments released after you last opened that match.

Sign in on the first screen, or choose **Create account** if you are new. After your first sign-in, choose favourite sports, teams, players and available countries/regions in the onboarding dialog; you can skip it to see every match without favourites, and change preferences later in settings. Selected interests move related matches and signals to the top. Your account preferences are restored when you sign in on another device. Passwords are stored as scrypt hashes; sessions use HttpOnly cookies and expire after 30 days. Account recovery and email verification are not implemented yet.

## 7. Configuration (`server/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | (required) | MongoDB connection string |
| `MONGODB_DB` | `fansignal` | Database name |
| `PORT` | `3000` | HTTP port |
| `SEED_ON_START` | `true` | Load or refresh the demo catalogue on start |
| `TRUST_PROXY` | `false` | Set `true` behind Render, Railway or Nginx so HTTPS and client IPs are detected |
| `RATE_LIMIT_PER_MINUTE` | `30` | Per-client limit for AI-powered endpoints and provider lookups |
| `PRIORITY_WEIGHTS` | `0.35,0.30,0.20,0.15` | Severity, impact, relevance and recency weights for Smart Signals |
| `AI_PROVIDER` | (auto) | `openai`, `gemini` or `none`. If empty, the server uses whichever key is set. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | (empty), `gpt-4o-mini` | OpenAI Chat Completions |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | (empty), `gemini-3.8-flash` | Google Gemini `generateContent` |
| `AI_TIMEOUT_MS` | `45000` | Timeout for AI provider requests in milliseconds |
| `DATA_MODE` | `live` | `live` uses provider-backed data; `demo` retains the scripted replay catalogue |
| `F1_SEASON` | `2024` | Historical Formula 1 season used when the provider free plan blocks current seasons |
| `FOOTBALL_SEASON` | Current UTC year | First API-Football player-stat season to try; if no statistics are available, FanSignal checks the previous four seasons. Set this to a season enabled by your provider plan. |
| `API_FOOTBALL_KEY` | (empty) | Enables API-Football fixtures, events and match details |
| `API_F1_KEY` | (empty) | API-Sports Formula 1 key; falls back to `API_FOOTBALL_KEY` |
| `CRICAPI_KEY` | (empty) | Enables CricAPI cricket matches |
| `SPORTMONKS_TOKEN` | (empty) | Enables Sportmonks cricket matches as an alternative |
| `PROVIDER_TIMEOUT_MS` | `12000` | Provider request timeout in milliseconds |
| `PROVIDER_CACHE_SECONDS` | `300` | How long provider results are cached in MongoDB |
| `WEB_DIST` | `../web/dist` | Folder of the built frontend that the server serves |

> **Check the AI model names before you rely on them.** Model names and availability change often. The server defaults to `gemini-3.8-flash` and upgrades retired Gemini 2.0 Flash settings automatically. If Gemini returns 404 for a configured model, FanSignal lists models available to that key and retries with one supporting `generateContent`. Confirm that any custom `OPENAI_MODEL` or `GEMINI_MODEL` is still offered in the provider's current documentation. Match Assistant shows provider-grounded facts if AI is unavailable and identifies invalid credentials in its source label; details are recorded in `ai_interactions`.

### How the AI explanation stays grounded

- The model receives only structured facts as JSON: match, score, clock, event and player.
- The prompt forbids predictions and new statistics.
- The server **validates** the answer. It must be 20 to 700 characters, and **every number in it must already appear in the facts**. Otherwise the answer is discarded and the labelled rule-based explanation is shown.
- The source label always says which kind of text you are reading. Successful answers are cached in `ai_interactions`, so repeat views do not call the provider again.
- Smart Signal rankings remain deterministic; opening a signal uses Gemini (when configured) to explain its factual context. What If calculations likewise stay deterministic, while Gemini can explain the scenario or the simulation results. Both keep a labelled rule-based explanation when AI is unavailable.

### Live provider lookups

**Profile & settings → Data sources** fetches real provider data, kept separate from the demo matchday. The data never mixes into the demo matchday.

- **API-Sports Formula 1** uses the configured `F1_SEASON` (2024 by default) and needs `API_F1_KEY` or `API_FOOTBALL_KEY`.
- **API-Sports Formula 1** race rankings supply race classification, driver positions and points.
- **OpenF1** supplies archived race-control and pit-stop events for Formula 1 timelines and does not require an API key.
- **API-Football** needs `API_FOOTBALL_KEY` and **Sportmonks** needs `SPORTMONKS_TOKEN`. Without a key the app says so; it does not show fake data.
- In the live player directory, football squads load when you open a team's page, and football profiles fetch season statistics on demand. Formula 1 drivers load from API-Sports rankings, and cricket players can be searched by name with `CRICAPI_KEY`. Free cricket player profiles may not include team assignments or performance statistics.

Free plans differ in coverage, rate limits and live access. Check each provider's current plan before a demo.

## 8. Data model (MongoDB)

| Collection | What it stores | Key indexes |
| --- | --- | --- |
| `teams` | Team and constructor directory | `sport, order` |
| `matches` | Fixtures and scorecards (`is_demo`, `data_source`, `last_updated`) | unique `provider_match_id + sport`; `sport + status`; `status + day`; `team_codes` |
| `players` | Profiles, match stats, form | unique `provider_player_id + sport`; `sport + team_code` |
| `match_events` | Timeline events, severity, impact and replay step | unique `provider_event_id`; `match_id + offset`; `player_id` |
| `scenario_templates` | Supported What If scenarios | `match_id`; `event_id` |
| `users` | Profile preferences, followed teams/regions and replay position | `_id` (account id) |
| `user_accounts` | Email and scrypt password hash for each account | unique `email` |
| `user_sessions` | Hashed login sessions with expiry | TTL on `expires_at` |
| `user_followed_matches` | Followed matches | unique `user_id + match_id` |
| `user_favourite_players` | Favourite players | unique `user_id + player_id` |
| `match_visits` | Last viewed time, replay position and event snapshot for each match (powers Catch Me Up) | unique `user_id + match_id` |
| `scenarios` | Each What If run: actual and hypothetical state stored separately | `user_id + created_at` |
| `recaps` | Generated recaps and the events they included | `user_id + created_at` |
| `ai_interactions` | AI requests, responses, validation failures | `context_type + context_id + facts_key`; `user_id` |
| `provider_cache` | Cached provider responses | **TTL** on `expires_at` |

Smart Signals priority is calculated per user on each request:

```
priority = 0.35 × severity + 0.30 × match impact + 0.20 × relevance + 0.15 × recency
```

Relevance increases for followed matches, favourite sports, favourite players, favourite teams and selected match regions. The dashboard also puts followed and preferred team/player/region matches first. Recency drops by 2 points per minute. The result is grouped as **High priority** (75 or more), **Worth watching** (40 to 74) or **Routine** (below 40).

## 9. API reference

All endpoints are under `/api` and return JSON. Errors look like `{ "detail": "…" }`.

**Used by the web app**

| Method | Path | Description |
| --- | --- | --- |
| GET | `/auth/options` | Available sports, teams, players and match regions for onboarding |
| GET | `/auth/me` | Current account session |
| POST | `/auth/signup` | Create an account |
| POST | `/auth/login` | Sign in with email and password |
| POST | `/auth/logout` | End the current account session |
| GET | `/dashboard` | Matches, ranked events, players, teams, scenarios, profile |
| PATCH | `/preferences` | Update `name`, `sports`, `teams`, `countries`, `matches`, `players`, and `preferencesComplete` (all optional; selections are validated) |
| POST | `/replay` | `{ "step": 0-3 }`: advance or reset the scripted matchday (0 also clears visits) |
| POST | `/visits/:matchId` | Record that the match was viewed |
| GET | `/recaps/:matchId?scope=missed\|match` | Catch Me Up events |
| POST | `/scenarios` | `{ "scenario": "goal" }`: run a What If calculation |
| POST | `/insight/:eventId` | Why It Matters text and its source label |
| POST | `/matches/:matchId/chat` | Match Assistant answer grounded in match, timeline, signal and player facts |
| GET | `/sources/:kind` | `f1`, `football` or `cricket` provider lookup |

**Additional endpoints**

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Server and database status |
| GET | `/matches?sport=&status=&day=` | Filtered matches |
| GET | `/matches/:id` | One match with its events, players and scenarios |
| GET | `/signals?sport=&level=` | Ranked signals and counts for each level |
| GET | `/players?q=&sport=&team=` | Player search (accent-insensitive) |
| GET | `/players/:id` | Player, available current-season football statistics, and their events |
| GET | `/teams?sport=` | Team directory |
| GET | `/scenarios/history` | Your saved What If runs |
| GET | `/recaps/history` | Your generated recaps |

Example: `curl -s http://localhost:3000/api/signals?level=High%20priority`

## 10. Sports intelligence architecture

In `DATA_MODE=live`, dashboard matches, teams and events come from provider-backed MongoDB records. Demo records remain isolated under `is_demo: true`. Football timelines are fetched on demand through `/api/matches/:id/details`, cached in `provider_cache`, and safely upserted into `match_events`.

Smart Signals use the existing weights:

```
priority = 0.35 × severity + 0.30 × impact + 0.20 × relevance + 0.15 × recency
```

Severity and impact depend on event type and match context. Relevance combines preferred sports, followed matches, favourite teams and favourite players. Recency uses live event minutes or timestamps. The API exposes the four normalized factors for each ranked event.

What If simulations use a transparent Poisson goal model and reproducible 10,000-iteration Monte Carlo runs. Measured inputs include score and match minute; scoring rates are fallback estimates unless a provider supplies compatible historical values. Gemini receives only completed probability results and may explain them, but cannot alter them.

Match Assistant and Catch Me Up retrieve structured match facts from MongoDB before Gemini is called. Gemini responses are cached in `ai_interactions`, and rule-based fallbacks remain available when AI is unavailable or validation fails.

New intelligence endpoints:

| Method | Path | Description |
| --- | --- | --- |
| GET | `/matches/:id/details` | Cached football events, statistics, lineups and player detail; F1 race timeline and classification |
| POST | `/matches/:id/simulate` | Reproducible Poisson/Monte Carlo football simulation |
| POST | `/matches/:id/chat` | Grounded match-specific Gemini assistant |

## 11. Tests

```sh
npm test
```

The suite (`server/test/api.test.js`) starts the real Express app and checks the full demo journey: data integrity, priority scoring, replay, Catch Me Up, What If isolation, preference isolation between guests, validation errors, provider messages and AI grounding. By default it uses an in-memory test repository, so it needs no database.

**Run the same suite against a real MongoDB** (recommended once after setup):

```sh
cd server
MONGODB_URI_TEST="mongodb://127.0.0.1:27017" npm test
# PowerShell: $env:MONGODB_URI_TEST="mongodb://127.0.0.1:27017"; npm test
```

This drops and recreates a separate database named `fansignal_test`. It never touches `fansignal`.

## 12. Deployment

Deploy as **one web service** that serves both the API and the built frontend. The frontend calls `/api/…` on its own origin and uses a same-site cookie, so this is the simplest setup that works without changes.

Example on **Render** (Web Service):

- Build command: `npm run setup && npm run build`
- Start command: `npm start`
- Environment: `MONGODB_URI`, `TRUST_PROXY=true`, `DATA_MODE=live`, and the provider keys for the sports you want enabled (`API_FOOTBALL_KEY`, `CRICAPI_KEY` or `SPORTMONKS_TOKEN`; `API_F1_KEY` is optional if `API_FOOTBALL_KEY` also grants Formula 1 access)
- In Atlas Network Access, allow the host's outbound IPs (or `0.0.0.0/0` for a short demo)

If the service was initially configured with `DATA_MODE=demo`, change it to `live` in Render's environment settings and redeploy. Keep provider keys in Render's secret environment variables; never commit them. A live mode without provider keys will not fall back to demo fixtures.

Hosting the frontend separately, for example on Vercel, would need frontend changes: an API base URL, `credentials: "include"` and a `SameSite=None; Secure` cookie.

## 13. Project structure

```
fansignal/
├── package.json              # root convenience scripts
├── docker-compose.yml        # optional local MongoDB
├── web/                      # React frontend (unchanged)
│   ├── src/                  # main.tsx, Dashboard.tsx, Pages.tsx, model.tsx, FormChart.tsx
│   ├── public/media/         # crests and photos
│   └── dist/                 # production build served by the API
└── server/
    ├── .env.example
    ├── scripts/seed.js       # npm run seed
    ├── src/
    │   ├── index.js          # startup: connect, indexes, seed, listen
    │   ├── app.js            # Express app (API + static frontend)
    │   ├── config.js         # environment configuration
    │   ├── db/mongoRepository.js   # all MongoDB access + index definitions
    │   ├── seed/             # demo matchday data + idempotent seeder
    │   ├── services/         # snapshot (scoring, replay, recaps), profile, ai, providers
    │   ├── routes/api.js     # REST endpoints
    │   └── middleware/http.js     # guest sessions, rate limit, errors
    └── test/                 # node:test suite + in-memory test repository
```

## 14. Visual assets

The football stadium and cricket photographs are hosted by Unsplash under image identifiers `photo-1522778119026-d647f0596c20` and `photo-1540747913346-19e32dc3e97e`. Club crests and the Premier League mark are supplied by ESPN's public team and league image CDN and the official IPL documents CDN, and belong to their respective owners. Fonts are distributed by Fontsource. The circuit illustration "Yas Marina 2021" by DarthKrilasar2 is shown cropped with a colour overlay: [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Yas_Marina_2021.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
