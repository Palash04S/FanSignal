import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  FlaskConical,
  MapPin,
  Radio,
  Star,
  TrendingUp,
  Zap,
  Flag,
  Bookmark,
} from "lucide-react";
import {
  useData,
  useToggle,
  Match,
  Crest,
  Event,
  SportIcon,
  sports,
  shorts,
} from "./model";
export function SignalItem({ event }: { event: Event }) {
  const { d } = useData();
  const m = d.matches.find((x) => x.id === event.match)!;
  const kind = event.kind;
  const eventTime = m.isDemo
    ? event.offset ? `${event.offset} min ago` : "Just now"
    : event.clock || "Time unavailable";
  return (
    <Link
      to={"/event/" + event.id}
      className={"signal-item " + m.sport.toLowerCase().replace(" ", "")}
    >
      <span className="signal-symbol">
        {kind === "Pit stop" ? (
          <Flag size={17} />
        ) : kind === "Wicket" ? (
          <Zap size={17} />
        ) : (
          <SportIcon name={m.sport} size={17} />
        )}
      </span>
      <div>
        <div className="signal-type">
          {kind}
          <span>·</span>
          <small>{eventTime}</small>
        </div>
        <strong>{event.title}</strong>
        <div className="signal-context">
          {shorts(m)}
          <span>·</span>
          {event.clock}
        </div>
      </div>
    </Link>
  );
}
function Spotlight({ matches }: { matches: Match[] }) {
  const [i, set] = useState(0);
  if (!matches.length) {
    return (
      <section className="spotlight football">
        <div className="hero-art" style={{ backgroundImage: "url(/media/stadium.jpg)" }} />
        <div className="hero-shade" />
        <div className="hero-mid"><div><div className="hero-league">Match Spotlight</div><h2>No live or upcoming matches</h2><div className="venue"><MapPin size={13} /> Provider data unavailable</div></div></div>
      </section>
    );
  }
  const safeIndex = i % matches.length;
  const m = matches[safeIndex];
  const f = m.sport === "Football",
    c = m.sport === "Cricket",
    hasScoreSides = m.sport !== "Formula 1" && m.teams.length >= 2;
  return (
    <section
      className={"spotlight " + (f ? "football" : c ? "cricket" : "formula")}
    >
      <div
        className="hero-art"
        style={{
          backgroundImage:
            "url(/media/" +
            (f ? "stadium.jpg" : c ? "cricket.jpg" : "racing.jpg") +
            ")",
        }}
      />
      <div className="hero-shade" />
      <div className="hero-top">
        <span className="hero-label">
          <Radio size={15} /> MATCH SPOTLIGHT
        </span>
        <div className="carousel">
          <span>
            0{safeIndex + 1} <i>/ {String(matches.length).padStart(2, "0")}</i>
          </span>
          <button
            aria-label="Previous spotlight"
            onClick={() => set((safeIndex + matches.length - 1) % matches.length)}
          >
            <ChevronLeft />
          </button>
          <button aria-label="Next spotlight" onClick={() => set((safeIndex + 1) % matches.length)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="hero-mid">
        <div>
          <div className="hero-league">
            <SportIcon name={m.sport} size={14} />
            {m.league}
          </div>
          <h2>
            {m.sport === "Formula 1" ? (
              <>{m.league}</>
            ) : (
              <>{m.teams[0]?.name || "Team 1"} <em>vs</em> {m.teams[1]?.name || "Team 2"}</>
            )}
          </h2>
          <div className="venue">
            <MapPin size={13} />
            {m.venue}
          </div>
        </div>
        {hasScoreSides && (
          <div className="hero-score">
            <div className="score-side">
              <Crest team={m.teams[0]} size={54} />
              <b>{m.teams[0].short}</b>
            </div>
            <div className="score-core">
              <span className="live-clock">
                <i />
                {m.clock}
              </span>
              <strong className={f ? "" : "small-score"}>
                {m.scores[0]} <em>–</em> {m.scores[1]}
              </strong>
            </div>
            <div className="score-side">
              <Crest team={m.teams[1]} size={54} />
              <b>{m.teams[1].short}</b>
            </div>
          </div>
        )}
      </div>
      <div className="hero-bottom">
        <Link className="primary" to={"/match/" + m.id}>
          Open match centre <ArrowUpRight size={16} />
        </Link>
        <div className="dots">
          {matches.map((v, k) => (
            <button
              key={v.id}
              aria-label={"Feature " + v.league}
              aria-pressed={i === k}
              onClick={() => set(k)}
              className={k === i ? "on" : ""}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
function Fixture({ m }: { m: Match }) {
  const { d } = useData();
  const toggle = useToggle();
  const fav = d.profile.matches.includes(m.id);
  return (
    <div className={"fixture " + (m.status === "Live" ? "live" : "")}>
      <Link to={"/match/" + m.id} className="fixture-link">
        <div className="fixture-clock">
          <b>{m.clock}</b>
          <small>
            {m.status === "Live"
              ? "LIVE"
              : m.status === "Upcoming"
                ? "KICK-OFF"
                : "FULL TIME"}
          </small>
        </div>
        <div className="teams">
          {m.teams.map((t) => (
            <div key={t.short}>
              <Crest team={t} />
              <strong>{t.name}</strong>
            </div>
          ))}
        </div>
        <div className="scores">
          {m.scores.map((s, i) => (
            <b key={i}>{s}</b>
          ))}
        </div>
      </Link>
      <button
        className={"icon follow " + (fav ? "active" : "")}
        onClick={() => toggle("matches", m.id)}
        aria-label={(fav ? "Unfollow " : "Follow ") + shorts(m)}
        aria-pressed={fav}
      >
        <Star size={16} fill={fav ? "currentColor" : "none"} />
      </button>
    </div>
  );
}
export function Dashboard() {
  const { d } = useData();
  const [sport, setSport] = useState("All sports"),
    [status, setStatus] = useState("All"),
    [day, setDay] = useState(0),
    [following, setFollowing] = useState(false);
  const personalScore = (m: Match) => {
    let score = 0;
    if (d.profile.matches.includes(m.id)) score += 1000;
    if (m.teams.some((team) => d.profile.teams.includes(team.name))) score += 300;
    if (d.events.some((event) => event.match === m.id && event.player && d.profile.players.includes(event.player))) score += 200;
    if (d.profile.countries.includes(m.region)) score += 100;
    if (d.profile.sports.includes(m.sport)) score += 25;
    return score;
  };
  const matches = d.matches.filter(
    (m) =>
      m.day === day &&
      (sport === "All sports" || m.sport === sport) &&
      (status === "All" || m.status === status) &&
      (!following || d.profile.matches.includes(m.id)),
  ).sort((a, b) => personalScore(b) - personalScore(a) || Number(b.status === "Live") - Number(a.status === "Live"));
  const groups = [...new Set(matches.map((m) => m.league))];
  const today = new Date();
  const activeDate = new Date(today);
  activeDate.setDate(today.getDate() + day);
  const spotlight = [...d.matches]
    .sort((a, b) =>
      personalScore(b) - personalScore(a) ||
      Number(b.status === "Live") - Number(a.status === "Live") ||
      Number(a.status === "Upcoming") - Number(b.status === "Upcoming"),
    )
    .slice(0, 3);
  const signals = [...d.events].sort((a, b) => a.offset - b.offset).slice(0, 3);
  return (
    <>
      <div className="page-heading">
        <div className="title-wrap">
          <h1>Match Centre</h1>
          <span className="demo-tag">
            <i />
            {d.data?.mode === "Demo" ? "Demo feed" : d.data?.sources?.football?.historical ? "Historical data" : d.data?.sources?.football?.freshness || "Data unavailable"}
          </span>
        </div>
        <div className="today">
          <CalendarDays size={15} />
          {today.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </div>
      </div>
      <Spotlight matches={spotlight} />
      <div className="dash-grid">
        <div>
          <div className="section-heading">
            <h2>Scoreboard</h2>
            <button
              className={"following " + (following ? "selected" : "")}
              onClick={() => setFollowing(!following)}
              aria-pressed={following}
            >
              <Star size={15} />
              Following
              {d.profile.matches.length > 0
                ? " (" + d.profile.matches.length + ")"
                : ""}
            </button>
          </div>
          <div className="sport-tabs">
            {sports.map((s) => (
              <button
                className={s === sport ? "selected" : ""}
                key={s}
                onClick={() => setSport(s)}
              >
                <SportIcon name={s} />
                {s}
              </button>
            ))}
          </div>
          <section className="panel fixtures">
            <div className="board-controls">
              <div className="status-tabs">
                {["All", "Live", "Upcoming", "Finished"].map((s) => (
                  <button
                    key={s}
                    className={s === status ? "selected" : ""}
                    onClick={() => setStatus(s)}
                  >
                    {s === "Live" && <i />}
                    {s}
                  </button>
                ))}
              </div>
              <div className="day-control">
                <button
                  aria-label="Previous day"
                  disabled={day === -1}
                  onClick={() => setDay(day - 1)}
                >
                  <ChevronLeft size={14} />
                </button>
                <span>
                  {day === 0
                    ? "Today"
                    : activeDate.toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                      })}
                </span>
                <button
                  aria-label="Next day"
                  disabled={day === 1}
                  onClick={() => setDay(day + 1)}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
            {groups.map((group) => {
              const entries = matches.filter((m) => m.league === group);
              const m = entries[0];
              return (
                <div key={group}>
                  <div className="league-row">
                    {group === "Premier League" ? (
                      <span className="league-badge">
                        <img src="/media/pl.png" alt="" />
                      </span>
                    ) : (
                      <span
                        className={
                          "league-badge " +
                          (m.sport === "Cricket" ? "blue" : "orange")
                        }
                      >
                        <SportIcon name={m.sport} />
                      </span>
                    )}
                    <b>{group}</b>
                    <span className="region">/ &nbsp;{m.region}</span>
                    <small>{m.sport}</small>
                  </div>
                  {entries.map((m) => (
                    <Fixture key={m.id} m={m} />
                  ))}
                </div>
              );
            })}
            {!groups.length && (
              <div className="empty">
                <Bookmark />
                <h3>
                  {following
                    ? "No followed matches here"
                    : "No fixtures for these filters"}
                </h3>
                <p>
                  {following
                    ? "Star a match in the scoreboard to follow it."
                    : "Choose another sport, status or date."}
                </p>
                <button
                  className="secondary"
                  onClick={() => {
                    setDay(0);
                    setStatus("All");
                    setSport("All sports");
                    setFollowing(false);
                  }}
                >
                  Show all matches
                </button>
              </div>
            )}
          </section>
        </div>
        <aside>
          <div className="section-heading">
            <h2>Signal desk</h2>
            <Activity size={19} className="lime" />
          </div>
          <section className="panel feed">
            <div className="card-title">
              <div className="icon-box">
                <Activity size={19} />
              </div>
              <h3>Smart Signals</h3>
              <span className="feed-live">
                <i /> LIVE
              </span>
            </div>
            {signals.map((e) => (
              <SignalItem key={e.id} event={e} />
            ))}
            <Link className="card-footer" to="/signals">
              View all signals
              <ArrowRight size={15} />
            </Link>
          </section>
          <section className="lab-teaser">
            <div className="lab-decoration">
              <FlaskConical />
            </div>
            <div className="micro">
              <FlaskConical size={13} /> SCENARIO LAB
            </div>
            <h3>What if?</h3>
            <p>Change one moment. Explore how the match could unfold.</p>
            <Link to="/lab">
              Explore the lab <ArrowUpRight size={15} />
            </Link>
          </section>
          <Link to="/recap/ars-che" className="recap-link">
            <TrendingUp size={18} />
            Catch me up
            <ChevronsRight size={16} />
          </Link>
        </aside>
      </div>
    </>
  );
}
