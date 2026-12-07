import { lazy, Suspense, useEffect, useState } from "react";
import {
  Link,
  useParams,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Activity,
  Star,
  FlaskConical,
  MapPin,
  History,
  Search,
  Users,
  Play,
  Radio,
  Check,
  ChevronRight,
  ChevronDown,
  GitCompareArrows,
  Database,
  RotateCcw,
  LogOut,
} from "lucide-react";

import {
  api,
  useData,
  useToggle,
  Event,
  Player,
  Match,
  Scenario,
  teamNames,
  shorts,
  Crest,
  SportIcon,
  sports,
  DirectoryTeam,
  directorySearch,
  teamDirectoryKey,
  sameTeam,
  teamUrl,
} from "./model";
import { SignalItem } from "./Dashboard";
const FormChart = lazy(() => import("./FormChart"));
type RaceClassification = {
  position: string | null;
  driverId: string | null;
  driver: string;
  abbreviation: string;
  team: string;
  points: string | null;
  pointsCalculated?: boolean;
  wins: string | null;
  laps: string | null;
  time: string;
};
export function Head({
  title,
  sub,
  to = "/",
  back = "Match Centre",
}: {
  title: string;
  sub?: string;
  to?: string;
  back?: string;
}) {
  return (
    <>
      <Link className="back" to={to}>
        <ArrowLeft size={14} />
        {back}
      </Link>
      <div className="subheading">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
    </>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Radio size={23} />
      <p>{text}</p>
    </div>
  );
}
function Level({ e }: { e: Event }) {
  const factors = e.factors;
  const explanation = factors
    ? `Severity ${factors.severity} · Impact ${factors.impact} · Relevance ${factors.relevance} · Recency ${factors.recency}`
    : null;
  return (
    <span className={"level " + (e.priority >= 75 ? "high" : "")} title={explanation || undefined}>
      {e.level} · {e.priority}
    </span>
  );
}
export function Signals() {
  const { d } = useData();
  const [sport, set] = useState("All sports"),
    [level, sl] = useState("All priorities");
  const list = [...d.events]
    .filter(
      (e) =>
        (sport === "All sports" ||
          d.matches.find((m) => m.id === e.match)?.sport === sport) &&
        (level === "All priorities" || e.level === level),
    )
    .sort((a, b) => b.priority - a.priority);
  return (
    <>
      <Head
        title="Smart Signals"
        sub="Matchday developments, ranked by impact and your interests."
      />
      <div className="toolbar">
        <div className="sport-tabs">
          {sports.map((s) => (
            <button
              key={s}
              className={s === sport ? "selected" : ""}
              onClick={() => set(s)}
            >
              <SportIcon name={s} />
              {s}
            </button>
          ))}
        </div>
        <select
          aria-label="Signal priority"
          value={level}
          onChange={(e) => sl(e.target.value)}
        >
          {["All priorities", "High priority", "Worth watching", "Routine"].map(
            (x) => (
              <option key={x}>{x}</option>
            ),
          )}
        </select>
      </div>
      <div className="panel signal-list">
        {list.map((e) => (
          <div className="ranked" key={e.id}>
            <SignalItem event={e} />
            <Level e={e} />
          </div>
        ))}
        {!list.length && <Empty text="No signals match these filters." />}
      </div>
    </>
  );
}
export function MatchPage() {
  const { d, refresh } = useData();
  const { id } = useParams();
  const m = d.matches.find((x) => x.id === id);
  const toggle = useToggle();
  const events = d.events.filter((e) => e.match === id);
  const [detailEvents, setDetailEvents] = useState<Event[]>(events);
  const [chatQuestion, setChatQuestion] = useState("");
  const [chatAnswer, setChatAnswer] = useState<{ text: string; source: string } | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState("");
  const [visitError, setVisitError] = useState("");
  const [playersError, setPlayersError] = useState("");
  const [raceResults, setRaceResults] = useState<{
    rows: RaceClassification[];
    error: string;
    source: string;
  } | null>(null);
  useEffect(() => {
    if (!m) return;
    setVisitError("");
    api("visits/" + m.id, "POST").catch((error) => {
      setVisitError(String(error.message || "Could not save this visit for Catch Me Up."));
    });
    if ((m.sport === "Football" || m.sport === "Formula 1") && d.mode === "Live") {
      setTimelineLoading(true);
      setTimelineError("");
      setPlayersError("");
      setRaceResults(null);
      api<{
        events: Event[];
        detailsError?: string | null;
        playerError?: string | null;
        raceResults?: RaceClassification[];
        raceResultsError?: string | null;
        raceResultsSource?: string | null;
      }>("matches/" + m.id + "/details")
        .then((result) => {
          setDetailEvents(result.events || []);
          setTimelineError(result.detailsError || "");
          setPlayersError(result.playerError || "");
          if (m.sport === "Formula 1") {
            setRaceResults({
              rows: result.raceResults || [],
              error: result.raceResultsError || "",
              source: result.raceResultsSource || "",
            });
          }
          refresh().catch(() => {});
        })
        .catch((error) => {
          setTimelineError(String(error.message || "Provider details unavailable"));
          setPlayersError(String(error.message || "Player details unavailable"));
        })
        .finally(() => setTimelineLoading(false));
    } else {
      setDetailEvents(events);
      setRaceResults(null);
      setPlayersError("");
    }
  }, [id, d.mode]);
  if (!m) return <Missing />;
  const followed = d.profile.matches.includes(m.id);
  const raceRows = raceResults?.rows || [];
  const podiumRows = raceRows.slice(0, 3);
  const hasCalculatedRacePoints = raceRows.some((row) => row.pointsCalculated);
  return (
    <>
      <Head title={teamNames(m)} sub={m.league + " · " + m.region} />
      <div className="detail-grid">
        <div>
          <section className="panel detail-score">
            <div className="row-between">
              <span className="micro">
                <SportIcon name={m.sport} />
                {m.sport}
              </span>
              <span className="demo-tag">
                <i />
                {m.historical ? "2024 Historical Data" : m.isDemo ? "Demo fixture" : m.dataSource ? "Actual data · " + m.dataSource : "Actual data"}
              </span>
            </div>
            <div className="big-score">
              {m.teams.map((t, i) => (
                <div key={t.name}>
                  <Crest team={t} size={62} />
                  <h3>
                    {m.sport === "Formula 1" ? (
                      t.name
                    ) : (
                      <Link to={teamUrl(t)}>{t.name}</Link>
                    )}
                  </h3>
                  <strong>{m.scores[i]}</strong>
                </div>
              ))}
            </div>
            <div className="center-line">
              <span className="live-clock">
                {m.status} · {m.clock}
              </span>
              <span>
                <MapPin size={14} />
                {m.venue}
              </span>
            </div>
          </section>
          {m.sport === "Formula 1" && (
            <section className="panel block f1-results">
              <div className="f1-results-heading">
                <div>
                  <span className="micro">FINAL CLASSIFICATION</span>
                  <h2>Race results</h2>
                </div>
                {raceResults?.source && <small>Source · {raceResults.source}</small>}
              </div>
              {timelineLoading ? (
                <Empty text="Loading official race classification…" />
              ) : raceRows.length ? (
                <>
                  <p className="f1-results-count">{raceRows.length} classified drivers</p>
                  <div className="f1-podium" aria-label="Race podium">
                    {podiumRows.map((row, index) => {
                      const position = Number(row.position) || index + 1;
                      const playerId = row.driverId ? `f1-driver-${row.driverId}` : "";
                      const hasProfile = d.players.some((player) => player.id === playerId);
                      return (
                        <article
                          className={"f1-podium-card f1-podium-card--" + (position === 1 ? "winner" : position === 2 ? "second" : "third")}
                          key={`${row.driverId || row.driver}-${index}`}
                        >
                          <span className="f1-podium-position">P{position}</span>
                          <strong className="f1-podium-driver">
                            {hasProfile ? <Link to={"/player/" + playerId}>{row.driver}</Link> : row.driver}
                          </strong>
                          <span className="f1-podium-team">{row.team || "Constructor unavailable"}</span>
                          {row.points != null && (
                            <span className="f1-podium-points">
                              {row.points} pts{row.pointsCalculated ? "*" : ""}
                            </span>
                          )}
                        </article>
                      );
                    })}
                  </div>
                  <div className="f1-classification-wrap">
                    <table className="f1-classification">
                      <thead>
                        <tr>
                          <th scope="col">Pos</th>
                          <th scope="col">Driver / constructor</th>
                          <th scope="col">Points</th>
                          <th scope="col">Race time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {raceRows.map((row, index) => {
                          const position = row.position || String(index + 1);
                          const playerId = row.driverId ? `f1-driver-${row.driverId}` : "";
                          const hasProfile = d.players.some((player) => player.id === playerId);
                          return (
                            <tr key={`${row.driverId || row.driver}-${index}`}>
                              <td className="f1-classification-position">{position}</td>
                              <td>
                                {hasProfile ? <Link to={"/player/" + playerId}>{row.driver}</Link> : row.driver}
                                <small>{row.team || "Constructor unavailable"}</small>
                              </td>
                              <td>{row.points ?? "—"}{row.pointsCalculated ? "*" : ""}</td>
                              <td>{row.time || (row.laps ? `${row.laps} laps` : "—")}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {hasCalculatedRacePoints && (
                    <p className="f1-points-note">
                      * Calculated using standard race points by finishing position; fastest-lap bonuses and shortened-race adjustments may differ.
                    </p>
                  )}
                </>
              ) : (
                <Empty text={raceResults?.error || "No provider classification is available for this race."} />
              )}
            </section>
          )}
          {m.sport !== "Formula 1" && (
            <section className="panel block">
              <h2>Match timeline</h2>
              {timelineLoading ? (
                <Empty text="Loading actual provider timeline…" />
              ) : detailEvents.length ? (
                [...detailEvents].sort((a, b) => a.offset - b.offset).map((e) => <SignalItem key={e.id} event={e} />)
              ) : (
                <Empty
                  text={
                    m.status === "Upcoming"
                      ? "The timeline starts at kick-off."
                      : timelineError
                        ? timelineError
                        : d.mode === "Live"
                          ? "No provider event breakdown is available for this fixture."
                          : "No event breakdown is available for this demo fixture."
                  }
                />
              )}
            </section>
          )}
        </div>
        <aside className="stack">
          <section className="panel block">
            <h2>Match actions</h2>
            {visitError && <p role="alert">{visitError}</p>}
            <button
              className="action-row"
              onClick={() => toggle("matches", m.id)}
            >
              <Star size={17} fill={followed ? "currentColor" : "none"} />
              {followed ? "Following match" : "Follow match"}
            </button>
            <Link className="action-row" to={"/recap/" + id}>
              <History size={17} />
              Catch me up
              <ChevronRight />
            </Link>
            {d.scenarios.some((s) => s.match === id) && (
              <Link className="action-row" to={"/lab/" + id}>
                <FlaskConical size={17} />
                Explore What If
                <ChevronRight />
              </Link>
            )}
          </section>
          <section className="panel block">
            <h2>Match assistant</h2>
            <div className="inset">
              {chatAnswer && <><p>{chatAnswer.text}</p><small>{chatAnswer.source}</small></>}
              {!chatAnswer && <p>Ask about the score, tactics, key events or possible outcomes.</p>}
            </div>
            <input
              value={chatQuestion}
              onChange={(e) => setChatQuestion(e.target.value)}
              placeholder="Ask about this match"
              aria-label="Ask Match Assistant"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  setChatBusy(true);
                  api<{ text: string; source: string }>("matches/" + m.id + "/chat", "POST", { question: chatQuestion })
                    .then(setChatAnswer)
                    .catch((error) => setChatAnswer({ text: String(error.message || error), source: "Error" }))
                    .finally(() => setChatBusy(false));
                }
              }}
            />
            <button
              className="secondary"
              disabled={chatBusy || chatQuestion.trim().length < 3}
              onClick={() => {
                setChatBusy(true);
                api<{ text: string; source: string }>("matches/" + m.id + "/chat", "POST", { question: chatQuestion })
                  .then(setChatAnswer)
                  .catch((error) => setChatAnswer({ text: String(error.message || error), source: "Error" }))
                  .finally(() => setChatBusy(false));
              }}
            >
              {chatBusy ? "Analyzing…" : "Ask assistant"}
            </button>
          </section>
          {m.sport !== "Formula 1" && (
            <section className="panel block">
              <h2>Players to watch</h2>
              {d.players
                .filter((p) => m.teams.some((team) => sameTeam(team, p.team)))
                .map((p) => (
                  <PlayerRow key={p.id} p={p} />
                ))}
              {!d.players.some((p) => m.teams.some((team) => sameTeam(team, p.team))) && (
                <p>{playersError || "Player coverage is unavailable for this fixture."}</p>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
export function EventPage() {
  const { d } = useData(),
    { id } = useParams();
  const event = d.events.find((e) => e.id === id);
  const [insight, set] = useState<{ text: string; source: string } | null>(
    null,
  );
  useEffect(() => {
    let alive = true;
    set(null);
    api<{ text: string; source: string }>("insight/" + id, "POST")
      .then((x) => {
        if (alive) set(x);
      })
      .catch(() => {
        if (alive && event)
          set({ text: event.why, source: event.player ? "Rule-based insight · provider event" : "Rule-based insight · factual event unavailable" });
      });
    return () => {
      alive = false;
    };
  }, [id]);
  if (!event) return <Missing />;
  const m = d.matches.find((m) => m.id === event.match)!,
    p = d.players.find((p) => p.id === event.player);
  return (
    <>
      <Head
        title={event.title}
        sub={shorts(m) + " · " + m.league + " · " + event.clock}
        to="/signals"
        back="Smart Signals"
      />
      <div className="detail-grid">
        <section className="panel block editorial">
          <div className="row-between">
            <span className="micro">
              <SportIcon name={m.sport} />
              {event.kind}
            </span>
            <Level e={event} />
          </div>
          <h2>{event.body}</h2>
          <hr />
          <h3>
            <Activity size={18} />
            Why it matters
          </h3>
          <p>{insight?.text || "Loading insight…"}</p>
          <small>{insight?.source}</small>
          {d.scenarios.some((s) => s.event === id) && (
            <Link
              className="primary"
              to={
                "/lab/" +
                m.id +
                "?scenario=" +
                d.scenarios.find((s) => s.event === id)?.id
              }
            >
              <FlaskConical size={16} />
              Explore What If
              <ArrowRight size={15} />
            </Link>
          )}
        </section>
        <aside className="stack">
          {p && (
            <section className="panel block">
              <h2>Featured player</h2>
              <PlayerRow p={p} />
            </section>
          )}
          <Link to={"/match/" + m.id} className="recap-link">
            <SportIcon name={m.sport} />
            Open match centre
            <ArrowRight size={16} />
          </Link>
        </aside>
      </div>
    </>
  );
}
function LabLive({ matches, initialId }: { matches: Match[]; initialId?: string }) {
  const { notice } = useData();
  const nav = useNavigate();
  const [matchId, setMatchId] = useState(initialId && matches.some((m) => m.id === initialId) ? initialId : matches[0]?.id || "");
  const [scenario, setScenario] = useState("home-scores-next");
  const [minute, setMinute] = useState("");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const match = matches.find((m) => m.id === matchId);
  const minuteDefault = match ? (parseInt(String(match.clock).replace(/[^0-9]/g, ""), 10) || 0) : 0;

  async function runSimulation() {
    if (!match) return;
    setBusy(true);
    try {
      const response = await api<any>("matches/" + match.id + "/simulate", "POST", {
        scenario,
        minute: minute === "" ? minuteDefault : Number(minute),
        homeScore: parseInt(match.scores?.[0] || "0", 10) || 0,
        awayScore: parseInt(match.scores?.[1] || "0", 10) || 0,
        homeMultiplier: scenario === "attacking-intensity" ? 1.25 : scenario === "defensive-intensity" ? 0.82 : 1,
        awayMultiplier: scenario === "away-scores-next" ? 1.35 : 1,
        seed: 2024,
      });
      setResult(response);
    } catch (error) {
      notice(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Head title="What If Lab" sub="Experimental simulations from actual football context" />
    <div className="detail-grid">
      <section className="panel block">
        <label>Actual match
          <select value={matchId} onChange={(e) => { setMatchId(e.target.value); setResult(null); nav("/lab/" + e.target.value); }}>
            {matches.map((m) => <option key={m.id} value={m.id}>{teamNames(m)} · {m.status}</option>)}
          </select>
        </label>
        <label>Scenario
          <select value={scenario} onChange={(e) => { setScenario(e.target.value); setResult(null); }}>
            <option value="home-scores-next">What if the home team scores next?</option>
            <option value="away-scores-next">What if the away team scores next?</option>
            <option value="attacking-intensity">What if attacking intensity increases?</option>
            <option value="defensive-intensity">What if defensive intensity increases?</option>
          </select>
        </label>
        <label>Match minute
          <input type="number" min="0" max="90" value={minute} placeholder={String(minuteDefault)} onChange={(e) => setMinute(e.target.value)} />
        </label>
        <button className="primary" disabled={!match || busy} onClick={runSimulation}>
          <FlaskConical size={16} /> {busy ? "Running 10,000 simulations…" : "Run simulation"} <ArrowRight size={15} />
        </button>
      </section>
      <aside className="panel block lab-info">
        <FlaskConical size={28} />
        <h2>Model assumptions</h2>
        <p>Baseline and scenario estimates use a reproducible Poisson model with 10,000 iterations.</p>
        <p>Fallback scoring rates are transparent estimates, not measured team statistics.</p>
      </aside>
    </div>
    {result && <section className="panel block result">
      <div className="micro"><FlaskConical size={15} /> HYPOTHETICAL SIMULATION</div>
      <h2>Match outcome probabilities</h2>
      <div className="comparison">
        <div><small>Home win</small><strong>{result.probabilities.home}%</strong></div>
        <div><small>Draw</small><strong>{result.probabilities.draw}%</strong></div>
        <div><small>Away win</small><strong>{result.probabilities.away}%</strong></div>
      </div>
      <p>Expected remaining goals: home {result.expectedRemainingGoals.home}, away {result.expectedRemainingGoals.away}.</p>
      <h3>Scenario analysis</h3>
      <p>{result.analysis}</p>
      <small>{result.analysisSource}</small>
      <small>Experimental simulation · not a guaranteed prediction</small>
    </section>}
  </>;
}

export function Lab() {
  const { d, notice } = useData(),
    { id } = useParams();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const matchId = id || d.scenarios[0]?.match;
  const choices = d.scenarios.filter((s) => s.match === matchId);
  const s =
    choices.find((choice) => choice.id === params.get("scenario")) ||
    choices[0] ||
    d.scenarios[0];
  if (!s && d.mode === "Live") {
    const liveFootball = d.matches.filter((m) => m.sport === "Football");
    return <LabLive matches={liveFootball} initialId={id} />;
  }
  if (!s) {
    return <><Head title="What If Lab" sub="Hypothetical simulations" /><section className="panel block"><Empty text="No supported What If scenarios are available in demo mode." /></section></>;
  }
  const e = d.events.find((event) => event.id === s.event);
  const [result, set] = useState<Scenario | null>(null),
    [busy, b] = useState(false);
  useEffect(() => {
    set(null);
  }, [s.id]);
  async function run() {
    b(true);
    try {
      set(await api<Scenario>("scenarios", "POST", { scenario: s.id }));
    } catch (e) {
      notice(String(e));
    } finally {
      b(false);
    }
  }
  return (
    <>
      <Head
        title="What If Lab"
        sub="Change one moment. Explore another possibility."
      />
      <div className="detail-grid">
        <section className="panel block">
          <label>
            Match context
            <select
              value={s.match}
              onChange={(e) => nav("/lab/" + e.target.value)}
            >
              {d.matches
                .filter((m) => d.scenarios.some((s) => s.match === m.id))
                .map((m) => (
                  <option value={m.id} key={m.id}>
                    {teamNames(m)}
                  </option>
                ))}
            </select>
          </label>
          <div className="inset">
            <span className="micro">ACTUAL EVENT · {e?.clock || "Unspecified"}</span>
            <h3>{e?.title || s.question}</h3>
            <p>{e?.body || "This is a separately labelled simulation; no factual event is fabricated."}</p>
          </div>
          <label>
            Alternative scenario
            <select
              value={s.id}
              onChange={(e) => setParams({ scenario: e.target.value })}
            >
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.question}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy} className="primary" onClick={run}>
            <FlaskConical size={16} />
            {busy ? "Calculating…" : "Explore scenario"}
            <ArrowRight size={15} />
          </button>
        </section>
        <aside className="panel block lab-info">
          <FlaskConical size={28} />
          <h2>Scenario rules</h2>
          <p>
            Change the selected event and compare its immediate effect on the
            match.
          </p>
          <p>{s.limit}</p>
        </aside>
      </div>
      {result && result.id === s.id && (
        <section aria-live="polite" className="panel block result">
          <div className="micro">
            <FlaskConical size={15} /> HYPOTHETICAL SIMULATION
          </div>
          <h2>{result.field}</h2>
          <div className="comparison">
            <div>
              <small>Actual</small>
              <strong>{result.before}</strong>
            </div>
            <ArrowRight />
            <div>
              <small>Hypothetical</small>
              <strong>{result.after}</strong>
            </div>
          </div>
          <p>{result.analysis}</p>
          <small>{result.analysisSource}</small>
          <small>
            Alternative scenario · The original match scorecard is preserved.
          </small>
        </section>
      )}
    </>
  );
}
export function Recap() {
  const { d } = useData(),
    { id } = useParams(),
    nav = useNavigate();
  const m = d.matches.find((m) => m.id === id);
  const [scope, ss] = useState("match"),
    [detail, sd] = useState(false),
    [data, set] = useState<{
      events: Event[];
      visited: { at: string } | null;
      aiRecap?: { text: string; source: string } | null;
    } | null>(null),
    [error, err] = useState("");
  useEffect(() => {
    let ok = true;
    set(null);
    err("");
    api<{
      events: Event[];
      visited: { at: string } | null;
      aiRecap?: { text: string; source: string } | null;
    }>(
      "recaps/" + id + "?scope=" + scope,
    )
      .then((r) => ok && set(r))
      .catch((e) => ok && err(e.message));
    return () => {
      ok = false;
    };
  }, [id, scope, d.profile.replay]);
  if (!m) return <Missing />;
  return (
    <>
      <Head title="Catch Me Up" sub="The moments that changed the match." />
      <section className="panel block reader">
        <div className="toolbar">
          <select
            aria-label="Recap match"
            value={id}
            onChange={(e) => nav("/recap/" + e.target.value)}
          >
            {d.matches.map((m) => (
              <option key={m.id} value={m.id}>
                {teamNames(m)}
              </option>
            ))}
          </select>
          <select
            aria-label="Recap period"
            value={scope}
            onChange={(e) => ss(e.target.value)}
          >
            <option value="match">Whole match</option>
            <option value="missed">Since last visit</option>
          </select>
        </div>
        <div className="inset">
          <span className="micro">
            {m.status} · {m.clock}
          </span>
          <h2>
            {shorts(m)} &nbsp; {m.scores.join(" – ")}
          </h2>
          <small>
            {data?.visited
              ? "Last viewed " +
                new Date(data.visited.at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "First visit · showing available events"}
          </small>
        </div>
        <div className="status-tabs">
          <button
            className={!detail ? "selected" : ""}
            onClick={() => sd(false)}
          >
            Quick recap
          </button>
          <button className={detail ? "selected" : ""} onClick={() => sd(true)}>
            Detailed recap
          </button>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p>Loading recap…</p>
        ) : (
          <>
            <h3>
              {data.events.length} important{" "}
              {data.events.length === 1 ? "moment" : "moments"}
            </h3>
            {(detail ? data.events : data.events.slice(-3)).map((e) => (
              <div className="recap-event" key={e.id}>
                <b>{e.clock}</b>
                <div>
                  <Link to={"/event/" + e.id}>{e.title}</Link>
                  <p>{detail ? e.body + " " + e.why : e.body}</p>
                </div>
              </div>
            ))}
            {!data.events.length && (
              <p>No new important events in this period.</p>
            )}
          </>
        )}
        {data?.aiRecap && (
          <div className="inset">
            <span className="micro">MATCH SUMMARY</span>
            <p>{data.aiRecap.text}</p>
            <small>{data.aiRecap.source}</small>
          </div>
        )}
        <Link className="text-link" to={"/match/" + id}>
          Back to match
          <ArrowRight size={15} />
        </Link>
      </section>
    </>
  );
}
function PlayerRow({ p }: { p: Player }) {
  return (
    <Link to={"/player/" + p.id} className="player-row">
      <Crest team={p.team} size={32} />
      <div>
        <b>{p.name}</b>
        <small>
          {p.role} · {p.country || p.team.name}
        </small>
      </div>
      <ChevronRight size={15} />
    </Link>
  );
}
function TeamRow({ team, count }: { team: DirectoryTeam; count: number }) {
  return (
    <Link className="player-row" to={teamUrl(team)}>
      <Crest team={team} size={32} />
      <div>
        <b>{team.name}</b>
        <small>
          {team.competition} · {count}{" "}
          {team.sport === "Formula 1" ? "drivers" : "players"}
        </small>
      </div>
      <ChevronRight size={15} />
    </Link>
  );
}

export function Players({ showTeams = false }: { showTeams?: boolean }) {
  const { d } = useData();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "",
    sport = params.get("sport") || "All sports",
    favourites = params.has("favourites");
  const [limit, setLimit] = useState(18);
  const [cricketSearchPlayers, setCricketSearchPlayers] = useState<Player[]>([]);
  const [cricketSearchLoading, setCricketSearchLoading] = useState(false);
  const [cricketSearchError, setCricketSearchError] = useState("");
  useEffect(() => setLimit(18), [query, sport, favourites, showTeams]);
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  const players = d.players.filter(
    (p) =>
      (sport === "All sports" || p.sport === sport) &&
      (!favourites || d.profile.players.includes(p.id)) &&
      directorySearch(query, p.name, p.team.name, p.team.short, p.role),
  );
  const shouldSearchCricket =
    !showTeams && (sport === "Cricket" || sport === "All sports") &&
    d.mode === "Live" && query.trim().length >= 2;
  useEffect(() => {
    if (!shouldSearchCricket) {
      setCricketSearchPlayers([]);
      setCricketSearchError("");
      setCricketSearchLoading(false);
      return;
    }
    let active = true;
    setCricketSearchLoading(true);
    setCricketSearchError("");
    const timer = setTimeout(() => {
      api<{ players: Player[] }>("players/search?q=" + encodeURIComponent(query))
        .then((result) => {
          if (active) setCricketSearchPlayers(result.players);
        })
        .catch((error) => {
          if (active) {
            setCricketSearchPlayers([]);
            setCricketSearchError((error as Error).message);
          }
        })
        .finally(() => {
          if (active) setCricketSearchLoading(false);
        });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [shouldSearchCricket, query]);
  const visiblePlayers = [
    ...players,
    ...cricketSearchPlayers.filter(
      (player) =>
        (!favourites || d.profile.players.includes(player.id)) &&
        directorySearch(query, player.name, player.country || "", player.role),
    ),
  ].filter((player, index, list) => list.findIndex((other) => other.id === player.id) === index);
  const filteredTeams = d.teams
    .filter(
      (t) =>
        (sport === "All sports" || t.sport === sport) &&
        (!favourites || d.profile.teams.includes(t.name)) &&
        directorySearch(query, t.name, t.short, t.competition),
    );
  const uniqueTeams = new Map<string, DirectoryTeam>();
  for (const team of filteredTeams) {
    const key = teamDirectoryKey(team);
    if (!uniqueTeams.has(key)) uniqueTeams.set(key, team);
  }
  const teams = [...uniqueTeams.values()].sort((a, b) => a.name.localeCompare(b.name));
  const count = showTeams ? teams.length : visiblePlayers.length,
    noun = showTeams ? "teams" : "players";
  return (
    <>
      <Head
        title="Players & teams"
        sub="Explore squads, player form and matchday performances."
      />
      <div className="toolbar">
        <div className="sport-tabs">
          {sports.map((v) => (
            <button
              key={v}
              aria-pressed={v === sport}
              className={v === sport ? "selected" : ""}
              onClick={() => filter("sport", v === "All sports" ? "" : v)}
            >
              <SportIcon name={v} />
              {v}
            </button>
          ))}
        </div>
        <Link className="secondary" to="/compare">
          <GitCompareArrows size={16} />
          Compare players
        </Link>
      </div>
      <section className="panel block catalogue">
        <div className="directory-tabs" aria-label="Browse directory">
          <Link
            aria-current={!showTeams ? "page" : undefined}
            to={{ pathname: "/players", search: params.toString() }}
          >
            Players <span>{visiblePlayers.length}</span>
          </Link>
          <Link
            aria-current={showTeams ? "page" : undefined}
            to={{ pathname: "/players/teams", search: params.toString() }}
          >
            Teams <span>{teams.length}</span>
          </Link>
        </div>
        <div className="toolbar">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={"Search " + noun}
              placeholder={
                showTeams
                  ? "Team, abbreviation or league"
                  : "Player, team or role"
              }
              value={query}
              onChange={(e) => filter("q", e.target.value)}
            />
          </label>
          <button
            className={"following " + (favourites ? "selected" : "")}
            aria-pressed={favourites}
            onClick={() => filter("favourites", favourites ? "" : "1")}
          >
            <Star size={15} />
            Favourites
          </button>
        </div>
        <small aria-live="polite">
          {count} {count === 1 ? (showTeams ? "team" : "player") : noun}
        </small>
        <div className="players-grid">
          {showTeams
            ? teams
                .slice(0, limit)
                .map((t) => (
                  <TeamRow
                    key={teamDirectoryKey(t)}
                    team={t}
                    count={d.players.filter((p) => sameTeam(p.team, t)).length}
                  />
                ))
            : visiblePlayers
                .slice(0, limit)
                .map((p) => <PlayerRow key={p.id} p={p} />)}
        </div>
        {count > limit && (
          <button
            className="secondary load-more"
            onClick={() => setLimit(limit + 18)}
          >
            Show more {noun} <ChevronDown size={14} />
          </button>
        )}
        {!count && showTeams && sport === "Formula 1" && d.mode === "Live" ? (
          <div className="empty">
            <Radio size={23} />
            <p>{d.data.sources.f1?.playerError || "No Formula 1 driver or constructor data is available from the provider."}</p>
          </div>
        ) : !count && !showTeams &&
          (sport === "Cricket" || (sport === "All sports" && query.trim().length >= 2)) &&
          d.mode === "Live" ? (
          <div className="empty">
            <Radio size={23} />
            <p>
              {query.trim().length < 2
                ? "Search by a cricket player's name to load their free CricAPI profile. Free player data does not include verified team squads."
                : cricketSearchLoading
                  ? "Searching CricAPI player profiles…"
                  : cricketSearchError || "No player profiles matched that search."}
            </p>
          </div>
        ) : !count && !showTeams && d.mode === "Live" ? (
          <div className="empty">
            <Radio size={23} />
            <p>No live player profiles have been loaded yet. Open a team page to load its available provider squad.</p>
            <Link className="secondary" to="/players/teams">Browse teams <ArrowRight size={15} /></Link>
          </div>
        ) : !count ? <Empty text={"No matching " + noun + "."} /> : null}
      </section>
    </>
  );
}

export function TeamPage() {
  const { d, refresh } = useData(),
    toggle = useToggle(),
    { code } = useParams();
  const [squadLoading, setSquadLoading] = useState(false);
  const [squadError, setSquadError] = useState("");
  const team = d.teams.find(
    (t) =>
      teamDirectoryKey(t) === code?.toLowerCase() ||
      t.short.toLowerCase() === code?.toLowerCase() ||
      t.providerTeamId?.toLowerCase() === code?.toLowerCase(),
  );
  async function loadSquad() {
    if (!team) return;
    setSquadLoading(true);
    setSquadError("");
    try {
      if (!team.providerTeamId) {
        setSquadError("This team has no provider ID, so its live squad cannot be fetched.");
        return;
      }
      await api("teams/" + encodeURIComponent(team.providerTeamId || team.short) + "/squad");
      await refresh();
    } catch (e) {
      setSquadError((e as Error).message);
    } finally {
      setSquadLoading(false);
    }
  }
  useEffect(() => {
    if (team && team.sport === "Football" && team.providerTeamId && d.mode === "Live") {
      loadSquad();
    }
  }, [team?.providerTeamId, team?.short, team?.sport, d.mode]);
  if (!team) return <Missing />;
  const squad = d.players.filter((p) => sameTeam(p.team, team));
  const unavailableSquadMessage = team.sport === "Cricket"
    ? "Free CricAPI player data does not include verified team squads. Search by player name from the Players tab."
    : team.sport === "Formula 1"
      ? d.data.sources.f1?.playerError || "Driver roster data is not available for this constructor yet."
      : !team.providerTeamId
        ? "This team has no provider ID, so its live squad cannot be fetched."
        : "No player roster has been loaded for this team yet.";
  const matches = d.matches
    .filter((m) => m.teams.some((matchTeam) => sameTeam(matchTeam, team)))
    .sort((a, b) => a.day - b.day);
  const favourite = d.profile.teams.includes(team.name);
  return (
    <>
      <Head
        title={team.name}
        sub={
          team.sport === "Formula 1"
            ? "Formula 1 constructor"
            : team.competition + " · " + team.sport
        }
        to="/players/teams"
        back="Teams"
      />
      <div className="detail-grid">
        <section className="panel block">
          <div className="row-between">
            <div>
              <span className="micro">{team.short} · {d.mode === "Live" ? "PROVIDER SQUAD" : "DEMO ROSTER"}</span>
              <h2>
                {team.sport === "Formula 1"
                  ? "Featured drivers"
                  : "Featured squad"}
              </h2>
            </div>
            <Crest team={team} size={47} />
          </div>
          {squad.map((p) => <PlayerRow key={p.id} p={p} />)}
          {!squad.length && d.mode === "Live" && (
            <div className="inset">
              <p>
                {squadLoading
                  ? "Loading the provider squad…"
                  : squadError || unavailableSquadMessage}
              </p>
              {!squadLoading && team.sport === "Football" && team.providerTeamId && (
                <button className="secondary" onClick={loadSquad}>Load squad</button>
              )}
            </div>
          )}
          {!squad.length && d.mode === "Demo" && <p>No roster entries are available for this demo team.</p>}
        </section>
        <aside className="stack">
          <button
            className="secondary"
            aria-pressed={favourite}
            onClick={() => toggle("teams", team.name)}
          >
            <Star size={16} fill={favourite ? "currentColor" : "none"} />
            {favourite ? "Favourite team saved" : "Favourite team"}
          </button>
          <section className="panel block">
            <h2>Fixtures & results</h2>
            {matches.map((m) => (
              <Link key={m.id} className="player-row" to={"/match/" + m.id}>
                <SportIcon name={m.sport} />
                <div>
                  <b>{teamNames(m)}</b>
                  <small>
                    {m.day === 0
                      ? "Today"
                      : m.day === 1
                        ? "Tomorrow"
                        : "Yesterday"}{" "}
                    · {m.status} · {m.clock}
                    {m.sport !== "Formula 1" && m.status !== "Upcoming"
                      ? " · " + m.scores.join(" – ")
                      : ""}
                  </small>
                </div>
                <ChevronRight size={15} />
              </Link>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
export function PlayerPage() {
  const { d } = useData(),
    toggle = useToggle(),
    { id } = useParams();
  const catalogPlayer = d.players.find((player) => player.id === id);
  const [providerProfile, setProviderProfile] = useState<{ id: string; player: Player } | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  useEffect(() => {
    const cricketProfile = Boolean(id?.startsWith("cricket-player-") && !catalogPlayer);
    const footballProfile = Boolean(d.mode === "Live" && catalogPlayer?.sport === "Football");
    if (!cricketProfile && !footballProfile) {
      setProviderProfile(null);
      setProfileError("");
      setProfileLoading(false);
      return;
    }
    let active = true;
    setProviderProfile(null);
    setProfileError("");
    setProfileLoading(true);
    const request: Promise<{ player: Player; profileError?: string | null }> = cricketProfile
      ? api<{ player: Player; profileError?: string | null }>(
          "players/cricket/" + encodeURIComponent(id!.slice("cricket-player-".length)),
        )
      : api<{ player: Player; profileError?: string | null }>("players/" + encodeURIComponent(id!));
    request
      .then((result) => {
        if (active) {
          setProviderProfile({ id: id!, player: result.player });
          setProfileError(result.profileError || "");
        }
      })
      .catch((error) => {
        if (active) setProfileError((error as Error).message);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, catalogPlayer?.id, d.mode]);
  const p = providerProfile && providerProfile.id === id ? providerProfile.player : catalogPlayer;
  if (!p) {
    if (profileLoading) {
      return <section className="panel block"><p>Loading provider player profile…</p></section>;
    }
    if (profileError) return <section className="panel block" role="alert"><p>{profileError}</p></section>;
    return <Missing />;
  }
  const fav = d.profile.players.includes(p.id);
  const events = d.events.filter((e) => e.player === id);
  const fixtures = p.teamKnown === false ? [] : d.matches.filter((m) =>
    m.teams.some((team) => sameTeam(team, p.team)),
  );
  const stats = Object.entries(p.stats || {});
  const form = p.form || [];
  return (
    <>
      <Head
        title={p.name}
        sub={p.role + " · " + (p.teamKnown === false ? p.country || "Team not supplied" : p.team.name)}
        to="/players"
        back="Players"
      />
      <div className="detail-grid">
        <div className="panel block">
          <div className="row-between">
            <h2>Player performance</h2>
            {p.image && /^https?:\/\//.test(p.image)
              ? <img className="player-portrait" src={p.image} alt={p.name} loading="lazy" referrerPolicy="no-referrer" />
              : <Crest team={p.team} size={36} />}
          </div>
          <small>{d.mode === "Live" ? (p.partial ? "Partial provider profile · statistics may be incomplete" : "Provider performance") : "Latest demo performance"}</small>
          {profileLoading && <p>Loading provider player details…</p>}
          {profileError && <p className="auth-note" role="alert">{profileError}</p>}
          <div className="stat-grid">
            {stats.map(([k, v]) => (
              <div key={k}>
                <strong>{v}</strong>
                <small>{k}</small>
              </div>
            ))}
            {!stats.length && <p className="auth-note">{d.mode === "Live" ? "No verified statistics are available in the current provider feed." : "No match statistics are available for this player."}</p>}
          </div>
          <h3>Recent form</h3>
          {form.length ? (
            <>
              <p>{d.mode === "Demo" ? "Illustrative rating · last five appearances" : "Provider ratings when available"}</p>
              <div className="chart">
                <Suspense fallback={<p>Loading chart…</p>}>
                  <FormChart form={form} />
                </Suspense>
              </div>
              {stats.length > 0 && (
                <div className="inset">
                  <span className="micro">PLAYER SNAPSHOT</span>
                  <p>
                    {p.name} recorded {stats[0][1]} {stats[0][0].toLowerCase()}.
                    The latest form rating is {form[form.length - 1]} out of 10.
                  </p>
                </div>
              )}
            </>
          ) : <p>Recent form is not available from the current provider feed yet.</p>}
        </div>
        <aside className="stack">
          {p.teamKnown === false ? (
            <p className="auth-note">
              {p.country ? `Country: ${p.country}. ` : ""}
              The free provider feed does not confirm this player's current team.
            </p>
          ) : (
            <Link className="recap-link" to={teamUrl(p.team)}>
              <Crest team={p.team} size={22} />
              {p.team.name}
              <ChevronRight size={15} />
            </Link>
          )}
          <button className="secondary" onClick={() => toggle("players", p.id)}>
            <Star size={16} fill={fav ? "currentColor" : "none"} />
            {fav ? "Favourited" : "Favourite player"}
          </button>
          {p.teamKnown !== false && (
            <Link className="secondary" to={"/compare/" + p.id}>
              <Users size={16} />
              Compare players
            </Link>
          )}
          <section className="panel block">
            <h2>{events.length ? "Match impact" : "Related fixtures"}</h2>
            {events.map((e) => (
              <SignalItem key={e.id} event={e} />
            ))}
            {!events.length &&
              fixtures.map((m) => (
                <Link key={m.id} className="player-row" to={"/match/" + m.id}>
                  <SportIcon name={m.sport} />
                  <div>
                    <b>{teamNames(m)}</b>
                    <small>
                      {m.league} · {m.clock}
                    </small>
                  </div>
                  <ChevronRight size={15} />
                </Link>
              ))}
          </section>
        </aside>
      </div>
    </>
  );
}
export function Compare() {
  const { d } = useData(),
    { id } = useParams();
  const [aid, sa] = useState(id || d.players[0]?.id || "");
  const a = d.players.find((p) => p.id === aid) || d.players.find((p) => p.id === id) || d.players[0];
  const options = a ? d.players.filter((p) => p.sport === a.sport && p.id !== a.id) : [];
  const [bid, sb] = useState("");
  const b = options.find((p) => p.id === bid) || options[0];
  if (!a || !b) {
    return (
      <>
        <Head title="Compare players" sub="Compare compatible player statistics when available." to="/players" back="Players" />
        <section className="panel block">
          <Empty text="Player comparison is unavailable until at least two compatible player profiles are loaded." />
          <Link className="secondary" to="/players/teams">Browse teams <ArrowRight size={15} /></Link>
        </section>
      </>
    );
  }
  const metricKeys = [...new Set([...Object.keys(a.stats || {}), ...Object.keys(b.stats || {})])];
  return (
    <>
      <Head
        title="Compare players"
        sub="Side-by-side player statistics when compatible data is available."
        to="/players"
        back="Players"
      />
      <section className="panel block reader">
        <div className="compare-select">
          <label>
            First player
            <select
              value={a.id}
              onChange={(e) =>
                sa(e.target.value)
              }
            >
              {d.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Second player
            <select value={b.id} onChange={(e) => sb(e.target.value)}>
              {options.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="compare-line">
          <Crest team={a.team} size={44} />
          <b>Match statistics</b>
          <Crest team={b.team} size={44} />
        </div>
        {metricKeys.map((k) => (
          <div className="compare-line" key={k}>
            <strong>{a.stats[k] ?? "—"}</strong>
            {k}
            <strong>{b.stats[k] ?? "—"}</strong>
          </div>
        ))}
        <div className="compare-line">
          <strong>{a.form[a.form.length - 1] ?? "—"}</strong>Latest form rating
          <strong>{b.form[b.form.length - 1] ?? "—"}</strong>
        </div>
      </section>
    </>
  );
}
export function Settings() {
  const { d, save, refresh, notice, playing, setPlaying, accountEmail, signOut } = useData();
  const [name, sn] = useState(d.profile.name),
    [fav, sf] = useState(d.profile.sports),
    [teams, st] = useState(d.profile.teams),
    [countries, sc] = useState(d.profile.countries);
  const [source, ss] = useState(""),
    [src, set] = useState<{
      source: string;
      items: { title: string; detail: string }[];
    } | null>(null),
    [error, se] = useState(""),
    [busy, sb] = useState(false);
  async function load(k: string) {
    sb(true);
    ss(k);
    se("");
    set(null);
    try {
      set(await api("sources/" + k));
    } catch (e) {
      se((e as Error).message);
    } finally {
      sb(false);
    }
  }
  async function replay(step: number) {
    setPlaying(false);
    sb(true);
    try {
      await api("replay", "POST", { step });
      await refresh();
      notice(step ? "Demo advanced by one event." : "Demo replay reset.");
    } catch (e) {
      notice(String(e));
    } finally {
      sb(false);
    }
  }
  return (
    <>
      <Head
        title="Profile & settings"
        sub="Personalise your matchday and manage the demo feed."
      />
      <div className="detail-grid">
        <section className="panel block">
          <h2>Your preferences</h2>
          <label>
            Display name
            <input
              maxLength={32}
              value={name}
              onChange={(e) => sn(e.target.value)}
            />
          </label>
          <h3>Favourite sports</h3>
          <div className="pills">
            {sports.slice(1).map((s) => (
              <button
                key={s}
                className={fav.includes(s) ? "selected" : ""}
                onClick={() =>
                  sf(fav.includes(s) ? fav.filter((x) => x !== s) : [...fav, s])
                }
              >
                <SportIcon name={s} />
                {s}
              </button>
            ))}
          </div>
          <h3>Favourite teams and drivers</h3>
          <div className="pills">
            {[
              ...new Set([
                ...d.teams.map((t) => t.name),
                ...d.matches.flatMap((m) => m.teams.map((t) => t.name)),
              ]),
            ].map((t) => (
              <button
                key={t}
                className={teams.includes(t) ? "selected" : ""}
                onClick={() =>
                  st(
                    teams.includes(t)
                      ? teams.filter((x) => x !== t)
                      : [...teams, t],
                  )
                }
              >
                {t}
              </button>
            ))}
          </div>
          <h3>Countries & regions</h3>
          <div className="pills">
            {[...new Set(d.matches.map((m) => m.region).filter(Boolean))].map((country) => (
              <button
                key={country}
                className={countries.includes(country) ? "selected" : ""}
                onClick={() => sc(countries.includes(country)
                  ? countries.filter((x) => x !== country)
                  : [...countries, country])}
              >
                {country}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!name.trim()}
            onClick={async () => {
              await save({ name: name.trim(), sports: fav, teams, countries });
              notice("Preferences saved.");
            }}
          >
            <Check size={16} />
            Save preferences
          </button>
        </section>
        <aside className="stack">
          <section className="panel block">
            <h2>Account</h2>
            <p>{accountEmail}</p>
            <button className="secondary" onClick={() => signOut().catch((e) => notice(String(e)))}>
              <LogOut size={15} /> Sign out
            </button>
          </section>
          <section className="panel block">
            <div className="micro">
              <Radio size={15} /> DEMO FEED
            </div>
            <h2>Matchday replay</h2>
            <p>
              Play the next scripted event to update the scorecard, signals and
              missed-event recap.
            </p>
            <small>
              {d.profile.replay} of {d.replayMax} events played
            </small>
            <button
              className="secondary"
              disabled={busy || d.profile.replay === d.replayMax}
              onClick={() => replay(d.profile.replay + 1)}
            >
              <Play size={14} />
              Play next event
            </button>
            {d.profile.replay < d.replayMax && (
              <button
                className="action-row"
                onClick={() => setPlaying(!playing)}
              >
                <Radio size={15} />
                {playing
                  ? "Pause automatic replay"
                  : "Auto-play every 15 seconds"}
              </button>
            )}
            {d.profile.replay > 0 && (
              <button
                className="text-link"
                disabled={busy}
                onClick={() => replay(0)}
              >
                <RotateCcw size={13} />
                Reset replay
              </button>
            )}
          </section>
          <section className="panel block">
            <h2>Data sources</h2>
            <p>Explore provider coverage separately from the demo fixtures.</p>
            {[
              ["f1", "OpenF1 race archive"],
              ["football", "API-Football live fixtures"],
              ["cricket", "Sportmonks live cricket"],
            ].map(([k, n]) => (
              <button
                key={k}
                disabled={busy}
                className="action-row"
                onClick={() => load(k)}
              >
                <Database size={15} />
                {n}
                <ChevronRight size={15} />
              </button>
            ))}
            {busy && source && <p>Loading…</p>}
            {error && <p role="status">{error}</p>}
            {src && (
              <div className="source-result">
                <h3>{src.source}</h3>
                {src.items.length ? (
                  src.items.map((x, i) => (
                    <p key={i}>
                      <b>{x.title}</b>
                      <br />
                      {x.detail}
                    </p>
                  ))
                ) : (
                  <p>No live fixtures returned.</p>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
export function Missing() {
  return (
    <>
      <Head
        title="Page unavailable"
        sub="This item is outside the current demo matchday."
      />
      <Link className="primary" to="/">
        Return to Match Centre
      </Link>
    </>
  );
}
