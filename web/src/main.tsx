import { useEffect, useState, useCallback, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Routes,
  Route,
  Link,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Search,
  Activity,
  LayoutDashboard,
  FlaskConical,
  UsersRound,
  ChevronDown,
  X,
  ArrowUpRight,
  UserRound,
  Radio,
  RefreshCw,
} from "lucide-react";
import {
  api,
  Ctx,
  Data,
  Profile,
  teamNames,
  Crest,
  SportIcon,
  directorySearch,
  teamUrl,
} from "./model";
import { Dashboard } from "./Dashboard";
import { AuthPage, PreferencesModal } from "./Auth";
import {
  Signals,
  MatchPage,
  EventPage,
  Lab,
  Recap,
  Players,
  TeamPage,
  PlayerPage,
  Compare,
  Settings,
  Missing,
} from "./Pages";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-700-italic.css";
import "@fontsource/barlow/latin-800-italic.css";
import "./style.css";
const navs = [
  { path: "/", label: "Match Centre", icon: LayoutDashboard },
  { path: "/signals", label: "Smart Signals", icon: Activity },
  { path: "/lab", label: "What If Lab", icon: FlaskConical },
  { path: "/players", label: "Players & teams", icon: UsersRound },
];
function Brand() {
  return (
    <Link to="/" aria-label="FanSignal home" className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      FanSignal
    </Link>
  );
}
function SearchBox({ d, close }: { d: Data; close: () => void }) {
  const [q, set] = useState("");
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dlg.current?.showModal();
  }, []);
  const matches = d.matches.filter((m) =>
    directorySearch(
      q,
      teamNames(m),
      m.league,
      m.sport,
      ...m.teamCodes,
      ...d.teams
        .filter((t) => m.teamCodes.includes(t.short))
        .map((t) => t.name),
    ),
  );
  const players = d.players.filter((p) =>
    directorySearch(q, p.name, p.team.name, p.team.short, p.sport),
  );
  const teams = d.teams.filter((t) =>
    directorySearch(q, t.name, t.short, t.sport, t.competition),
  );
  const limit = q.trim() ? undefined : 4;
  return (
    <dialog
      ref={dlg}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dlg.current) close();
      }}
      aria-label="Search FanSignal"
    >
      <div className="search-head">
        <Search size={20} />
        <input
          autoFocus
          value={q}
          onChange={(e) => set(e.target.value)}
          placeholder="Search teams, matches or players"
          aria-label="Search teams, matches or players"
        />
        <button aria-label="Close search" className="icon" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="search-results">
        <h3>Matches</h3>
        {matches.slice(0, limit).map((m) => (
          <Link key={m.id} to={"/match/" + m.id} onClick={close}>
            <SportIcon name={m.sport} />
            <div>
              {teamNames(m)}
              <small>
                {m.league} · {m.clock}
              </small>
            </div>
            <ArrowUpRight size={15} />
          </Link>
        ))}
        {!matches.length && <p>No matches found.</p>}
        <h3>Teams</h3>
        {teams.slice(0, limit).map((t) => (
          <Link key={t.short} to={teamUrl(t)} onClick={close}>
            <Crest team={t} />
            <div>
              {t.name}
              <small>{t.competition}</small>
            </div>
            <ArrowUpRight size={15} />
          </Link>
        ))}
        {!teams.length && <p>No teams found.</p>}
        <h3>Players</h3>
        {players.slice(0, limit).map((p) => (
          <Link key={p.id} to={"/player/" + p.id} onClick={close}>
            <Crest team={p.team} />
            <div>
              {p.name}
              <small>{p.team.name}</small>
            </div>
            <ArrowUpRight size={15} />
          </Link>
        ))}
        {!players.length && <p>No players found.</p>}
      </div>
    </dialog>
  );
}
function App() {
  const [d, set] = useState<Data | null>(null),
    [error, se] = useState(""),
    [search, ss] = useState(false),
    [toast, nt] = useState("");
  const [playing, setPlaying] = useState(false);
  const [authState, setAuthState] = useState<"loading" | "signed-out" | "signed-in">("loading");
  const [accountEmail, setAccountEmail] = useState("");
  const location = useLocation(),
    navigate = useNavigate();
  const refresh = useCallback(async () => {
    set(await api<Data>("dashboard"));
    se("");
  }, []);
  useEffect(() => {
    let active = true;
    api<{ authenticated: boolean; email?: string }>("auth/me")
      .then((session) => {
        if (!active) return;
        if (!session.authenticated) {
          setAuthState("signed-out");
          return;
        }
        setAccountEmail(session.email || "");
        setAuthState("signed-in");
        refresh().catch((e) => se(e.message));
      })
      .catch((e) => {
        if (active) {
          se(e.message);
          setAuthState("signed-out");
        }
      });
    return () => { active = false; };
  }, [refresh]);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        (e.key === "k" && (e.metaKey || e.ctrlKey)) ||
        (e.key === "/" &&
          !["INPUT", "SELECT", "TEXTAREA"].includes(
            (e.target as HTMLElement).tagName,
          ))
      ) {
        e.preventDefault();
        ss((v) => !v);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    ss(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => nt(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!playing || !d) return;
    if (d.profile.replay >= d.replayMax) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        await api("replay", "POST", { step: d.profile.replay + 1 });
        await refresh();
      } catch {
        setPlaying(false);
        nt("Replay paused. Please try again.");
      }
    }, 15000);
    return () => clearTimeout(timer);
  }, [playing, d, refresh]);
  const save = async (p: Partial<Profile>) => {
    try {
      await api("preferences", "PATCH", p);
      await refresh();
    } catch (e) {
      nt("Could not save preferences. Please retry.");
      throw e;
    }
  };
  const onAuthenticated = async (email: string) => {
    setAccountEmail(email);
    setAuthState("signed-in");
    try {
      await refresh();
    } catch (e) {
      se((e as Error).message);
    }
  };
  const signOut = async () => {
    await api("auth/logout", "POST", {});
    set(null);
    setAccountEmail("");
    setAuthState("signed-out");
    navigate("/", { replace: true });
  };
  if (authState === "loading") {
    return <main><div className="empty"><Radio /><h2>Loading your account…</h2></div></main>;
  }
  if (authState === "signed-out") {
    return <AuthPage onAuthenticated={onAuthenticated} />;
  }
  return (
    <>
      <header>
        <div className="header-in">
          <Brand />
          <nav aria-label="Main navigation">
            {navs.map((n) => (
              <NavLink end={n.path === "/"} key={n.path} to={n.path}>
                <n.icon size={15} />
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="header-actions">
            <button
              className="search-btn"
              aria-label="Open search"
              onClick={() => ss(true)}
            >
              <Search size={17} />
              <span>Search</span>
              <kbd>/</kbd>
            </button>
            <button
              className="profile-btn"
              aria-label="Profile and settings"
              onClick={() => navigate("/settings")}
            >
              <span className="avatar">
                {d?.profile.name && d.profile.name !== "Guest" ? (
                  d.profile.name.slice(0, 2).toUpperCase()
                ) : (
                  <UserRound size={17} />
                )}
              </span>
              <ChevronDown size={13} />
            </button>
          </div>
        </div>
      </header>
      {d ? (
        <Ctx.Provider
          value={{ d, refresh, save, accountEmail, signOut, notice: nt, playing, setPlaying }}
        >
          <main>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/signals" element={<Signals />} />
              <Route path="/match/:id" element={<MatchPage />} />
              <Route path="/event/:id" element={<EventPage />} />
              <Route path="/lab/:id?" element={<Lab />} />
              <Route path="/recap/:id" element={<Recap />} />
              <Route path="/players" element={<Players />} />
              <Route path="/players/teams" element={<Players showTeams />} />
              <Route path="/players/teams/:code" element={<TeamPage />} />
              <Route path="/player/:id" element={<PlayerPage />} />
              <Route path="/compare/:id?" element={<Compare />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Missing />} />
            </Routes>
          </main>
          <footer>
            <Brand />
            <span>
              {d?.mode === "Demo" ? "Demo matchday · Illustrative scores and player statistics" : "Actual sports data · AI interpretations are labelled"}
            </span>
            <Link to="/settings">Feed settings</Link>
          </footer>
          {search && <SearchBox d={d} close={() => ss(false)} />}
          {!d.profile.preferencesComplete && <PreferencesModal />}
        </Ctx.Provider>
      ) : (
        <main>
          <div className="empty">
            <Radio />
            <h2>
              {error ? "Unable to load the matchday" : "Loading matchday…"}
            </h2>
            {error && (
              <button
                className="secondary"
                onClick={() => refresh().catch((e) => se(e.message))}
              >
                <RefreshCw size={15} />
                Retry
              </button>
            )}
          </div>
        </main>
      )}
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navs.map((n) => (
          <NavLink key={n.path} end={n.path === "/"} to={n.path}>
            <n.icon size={18} />
            {n.label}
          </NavLink>
        ))}
      </nav>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <App />
  </HashRouter>,
);
