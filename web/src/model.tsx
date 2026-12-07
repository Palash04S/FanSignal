import { createContext, useContext } from "react";
import {
  Activity,
  CircleDot,
  Flag,
  LayoutGrid,
  Radio,
  Volleyball,
} from "lucide-react";
export type Team = {
  name: string;
  short: string;
  image: string;
  colour: string;
  providerTeamId?: string | null;
  sport?: string;
  competition?: string;
};
export type DirectoryTeam = Team & { sport: string; competition: string };
export type Match = {
  id: string;
  sport: string;
  league: string;
  region: string;
  teams: Team[];
  teamCodes: string[];
  scores: string[];
  status: string;
  clock: string;
  venue: string;
  day: number;
  lastUpdated?: string | null;
  isDemo?: boolean;
  historical?: boolean;
  dataSource?: string | null;
};
export type Event = {
  id: string;
  match: string;
  clock: string;
  offset: number;
  title: string;
  body: string;
  why: string;
  kind: string;
  player: string | null;
  factors?: { severity: number; impact: number; relevance: number; recency: number };
  priority: number;
  level: string;
};
export type Player = {
  id: string;
  name: string;
  sport: string;
  team: Team;
  country?: string | null;
  teamKnown?: boolean;
  role: string;
  stats: Record<string, number | string>;
  form: number[];
  image?: string | null;
  partial?: boolean;
};
export type Scenario = {
  id: string;
  match: string;
  event: string;
  question: string;
  field: string;
  before: number;
  delta: number;
  unit: string;
  analysis: string;
  analysisSource?: string;
  limit: string;
  after?: number;
};
export type Profile = {
  name: string;
  sports: string[];
  teams: string[];
  countries: string[];
  preferencesComplete: boolean;
  matches: string[];
  players: string[];
  replay: number;
  visited: Record<string, { at: string; replay: number }>;
};
export type Data = {
  teams: DirectoryTeam[];
  matches: Match[];
  events: Event[];
  players: Player[];
  scenarios: Scenario[];
  profile: Profile;
  replayMax: number;
  mode: "Live" | "Demo";
  data: {
    mode: "Live" | "Demo";
    sources: Record<string, {
      source: string;
      freshness: string;
      fetchedAt: string | null;
      historical: boolean;
      error?: string;
      playerError?: string;
      playerCount?: number;
      playersFetchedAt?: string | null;
      count: number;
    }>;
    refreshedAt: string | null;
  };
};
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    let msg = "Could not complete this request.";
    try {
      const data = await r.json();
      if (typeof data.detail === "string") msg = data.detail;
    } catch {}
    throw new Error(msg);
  }
  return r.json();
}
export const Ctx = createContext<{
  d: Data;
  refresh: () => Promise<void>;
  save: (p: Partial<Profile>) => Promise<void>;
  accountEmail: string;
  signOut: () => Promise<void>;
  notice: (s: string) => void;
  playing: boolean;
  setPlaying: (v: boolean) => void;
}>(null!);
export const useData = () => useContext(Ctx);
export const sports = ["All sports", "Football", "Cricket", "Formula 1"];
export function SportIcon({
  name,
  size = 16,
}: {
  name: string;
  size?: number;
}) {
  const Icon =
    {
      Football: Volleyball,
      Cricket: CircleDot,
      "Formula 1": Flag,
      "All sports": LayoutGrid,
      Signal: Activity,
    }[name] || Radio;
  return <Icon size={size} strokeWidth={1.8} />;
}
export function Crest({ team, size = 23 }: { team: Team; size?: number }) {
  return team.image ? (
    <img
      className="crest"
      src={/^https?:\/\//.test(team.image) ? team.image : "/media/" + team.image + ".png"}
      width={size}
      height={size}
      alt=""
    />
  ) : (
    <span
      className="monocrest"
      style={{
        background: team.colour,
        width: size,
        height: size,
        fontSize: Math.max(8, size * 0.3),
      }}
    >
      {team.short}
    </span>
  );
}
export function teamNames(m: Match) {
  return m.sport === "Formula 1"
    ? m.league
    : m.teams.map((t) => t.name).join(" vs ");
}
export function shorts(m: Match) {
  return m.sport === "Formula 1"
    ? "Abu Dhabi GP"
    : m.teams.map((t) => t.short).join(" vs ");
}
export function useToggle() {
  const { d, save } = useData();
  return (kind: "matches" | "players" | "teams", id: string) =>
    save({
      [kind]: d.profile[kind].includes(id)
        ? d.profile[kind].filter((x) => x !== id)
        : [...d.profile[kind], id],
    });
}

export function directorySearch(query: string, ...fields: string[]) {
  const normalise = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replaceAll("ø", "o")
      .replaceAll("ı", "i");
  return normalise(fields.join(" ")).includes(normalise(query));
}
export function teamDirectoryKey(team: Team) {
  const sport = team.sport?.trim().toLowerCase() || "";
  const providerId = team.providerTeamId?.trim().toLowerCase();
  const name = team.name.trim().toLowerCase();
  return `${sport}:${providerId || name}`;
}
export function sameTeam(a: Team, b: Team) {
  const sameSport = !a.sport || !b.sport || a.sport.toLowerCase() === b.sport.toLowerCase();
  if (!sameSport) return false;
  if (a.providerTeamId && b.providerTeamId) {
    return a.providerTeamId.toLowerCase() === b.providerTeamId.toLowerCase();
  }
  return a.short.toLowerCase() === b.short.toLowerCase();
}
export function teamUrl(team: Team) {
  return "/players/teams/" + encodeURIComponent(teamDirectoryKey(team));
}
