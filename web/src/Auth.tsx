import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, Check, LoaderCircle, Radio } from "lucide-react";
import { api, useData } from "./model";

type PlayerOption = { id: string; name: string; team: string; sport: string };
type AuthOptions = {
  sports: string[];
  teams: string[];
  countries: string[];
  playerOptions: PlayerOption[];
};
type Preferences = {
  sports: string[];
  teams: string[];
  players: string[];
  countries: string[];
};

function PreferenceChoices({
  field,
  values,
  selected,
  toggle,
}: {
  field: keyof Preferences;
  values: { id: string; label: string }[];
  selected: Preferences;
  toggle: (field: keyof Preferences, id: string) => void;
}) {
  return (
    <div className="auth-choice-grid">
      {values.map(({ id, label }) => {
        const active = selected[field].includes(id);
        return (
          <button
            type="button"
            key={id}
            className={"auth-choice " + (active ? "selected" : "")}
            aria-pressed={active}
            onClick={() => toggle(field, id)}
          >
            {active && <Check size={13} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function AuthPage({ onAuthenticated }: { onAuthenticated: (email: string) => Promise<void> }) {
  const [mode, setMode] = useState<"signup" | "login">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const path = mode === "signup" ? "auth/signup" : "auth/login";
      const body = mode === "signup"
        ? { name: name.trim(), email, password }
        : { email, password };
      const account = await api<{ email: string }>(path, "POST", body);
      await onAuthenticated(account.email);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-brand"><span className="brand-mark"><i /><i /><i /></span>FanSignal</div>
        <span className="micro"><Radio size={14} /> YOUR MATCHDAY, YOUR WAY</span>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-intro">
          {mode === "login"
            ? "Sign in to see your personalised matchday."
            : "Create an account first. You can choose favourites after signing in."}
        </p>
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => { setMode("login"); setError(""); }}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => { setMode("signup"); setError(""); }}>Create account</button>
        </div>
        <form onSubmit={submit}>
          {mode === "signup" && (
            <label className="auth-field">
              Display name
              <input autoComplete="name" maxLength={32} required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <label className="auth-field">
            Email
            <input autoComplete="email" type="email" maxLength={254} required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="auth-field">
            Password
            <input
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              type="password"
              minLength={mode === "signup" ? 8 : undefined}
              maxLength={128}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === "signup" && <small>Use at least 8 characters.</small>}
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary auth-submit" disabled={busy}>
            {busy ? <LoaderCircle size={16} className="auth-spinner" /> : <ArrowRight size={16} />}
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <small className="auth-security">Passwords are securely hashed and never stored as plain text.</small>
      </section>
    </main>
  );
}

export function PreferencesModal() {
  const { d, save, notice } = useData();
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const [selected, setSelected] = useState<Preferences>({
    sports: d.profile.sports,
    teams: d.profile.teams,
    players: d.profile.players,
    countries: d.profile.countries,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [optionsError, setOptionsError] = useState("");

  useEffect(() => {
    api<AuthOptions>("auth/options")
      .then(setOptions)
      .catch((e) => setOptionsError((e as Error).message));
  }, []);

  function toggle(field: keyof Preferences, id: string) {
    setSelected((current) => ({
      ...current,
      [field]: current[field].includes(id)
        ? current[field].filter((value) => value !== id)
        : [...current[field], id],
    }));
  }

  async function finish(preferences: Preferences) {
    setBusy(true);
    setError("");
    try {
      await save({ ...preferences, preferencesComplete: true });
      notice("Your matchday preferences are saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const choices = (
    field: keyof Preferences,
    values: { id: string; label: string }[],
  ) => (
    <PreferenceChoices field={field} values={values} selected={selected} toggle={toggle} />
  );

  return (
    <div className="preferences-overlay">
      <section className="preferences-dialog" role="dialog" aria-modal="true" aria-labelledby="preference-title">
        <span className="micro"><Radio size={14} /> PERSONALISE YOUR MATCHDAY</span>
        <h2 id="preference-title">Choose your favourites</h2>
        <p className="auth-intro">
          Pick any interests to move related matches and signals to the top. Leave everything unselected to see all matches equally.
        </p>
        {optionsError && <p className="auth-error" role="alert">{optionsError}</p>}
        {!options && !optionsError && <p className="auth-note">Loading available favourites…</p>}
        {options && (
          <div className="auth-preferences">
            <fieldset>
              <legend>Sports</legend>
              {choices("sports", options.sports.map((sport) => ({ id: sport, label: sport })))}
            </fieldset>
            <fieldset>
              <legend>Teams & drivers</legend>
              {choices("teams", options.teams.map((team) => ({ id: team, label: team })))}
            </fieldset>
            <fieldset>
              <legend>Players</legend>
              {options.playerOptions.length
                ? choices("players", options.playerOptions.map((player) => ({
                    id: player.id, label: `${player.name} · ${player.team}`,
                  })))
                : <p className="auth-note">Player picks will be available when squad data is provided. You can choose them later from player profiles.</p>}
            </fieldset>
            <fieldset>
              <legend>Countries & regions</legend>
              {options.countries.length
                ? choices("countries", options.countries.map((country) => ({ id: country, label: country })))
                : <p className="auth-note">No match regions are available yet.</p>}
            </fieldset>
          </div>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="preferences-actions">
          <button
            className="text-link"
            disabled={busy}
            onClick={() => finish({ sports: [], teams: [], players: [], countries: [] })}
          >
            Skip and show everything
          </button>
          <button className="primary" disabled={busy || !options} onClick={() => finish(selected)}>
            {busy ? "Saving…" : "Save favourites"} <ArrowRight size={15} />
          </button>
        </div>
      </section>
    </div>
  );
}
