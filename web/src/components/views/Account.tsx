"use client";
/* Account: Google or email sign-in / sign-up (Supabase Auth), profile name, sync status, sign out. */
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { friendlyAuthError, saveProfile, siteUrl, takeAuthRedirectError, type Profile } from "@/lib/cloud";
import { supabase } from "@/lib/supabase";
import type { SyncState } from "../App";
import { ActionButton, StatusPill } from "../fp";

type Mode = "signin" | "signup" | "link";

export default function Account({ user, profile, sync, historyCount, onProfile }: {
  user: User | null;
  profile: Profile | null;
  sync: SyncState;
  historyCount: number;
  onProfile: (p: Profile) => void;
}) {
  return (
    <main className="fp-wrap page page-narrow">
      <div className="page-head">
        <div>
          <div className="section-header fp-secondary">{user ? "Signed in" : "Sets sync across devices"}</div>
          <h1 className="title">{user ? "Account" : "Sign in"}</h1>
        </div>
        {user && (sync === "syncing" ? <StatusPill label="CLOUD" monoValue="SYNCING" dotColor="warn" /> : sync === "error" ? <StatusPill label="CLOUD" monoValue="OFFLINE" dotColor="warn" /> : <StatusPill label="CLOUD" monoValue="SYNCED" />)}
      </div>
      {user ? <Profile user={user} profile={profile} historyCount={historyCount} onProfile={onProfile} /> : <SignIn historyCount={historyCount} />}
    </main>
  );
}

function SignIn({ historyCount }: { historyCount: number }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "fault" | "valid" | "info"; text: string } | null>(null);

  useEffect(() => {
    const e = takeAuthRedirectError();
    if (e) setMsg({ tone: "fault", text: e });
  }, []);

  // Google: the browser goes to Google and comes back with ?code=..., which
  // supabase-js swaps for a session (PKCE). Same email = same account.
  const google = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: siteUrl() } });
    if (error) {
      setMsg({ tone: "fault", text: friendlyAuthError(error.message) });
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const auth = supabase().auth;
    try {
      if (mode === "signin") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: siteUrl(), data: { display_name: name || undefined } } });
        if (error) throw error;
        if (!data.session) setMsg({ tone: "valid", text: `Check ${email} · Confirm the address, then sign in` });
      } else {
        const { error } = await auth.signInWithOtp({ email, options: { emailRedirectTo: siteUrl(), shouldCreateUser: true } });
        if (error) throw error;
        setMsg({ tone: "valid", text: `Link sent to ${email} · Open it on this device` });
      }
    } catch (err) {
      const m = (err as Error).message;
      setMsg({ tone: "fault", text: /invalid login/i.test(m) ? "Wrong email or password" : /not confirmed/i.test(m) ? "Email not confirmed · Open the link we sent" : m });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} style={{ gap: "var(--space-4)" }}>
      <ActionButton variant="secondary" fullWidth disabled={busy} onClick={google}>
        <GoogleMark /> Continue with Google
      </ActionButton>
      <div className="micro fp-secondary auth-or" aria-hidden="true">or use email</div>
      <div className="fp-seg micro" role="group" aria-label="Sign-in method" style={{ alignSelf: "flex-start" }}>
        {([
          ["signin", "Sign in"],
          ["signup", "Create account"],
          ["link", "Email link"],
        ] as [Mode, string][]).map(([m, l]) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setMsg(null); }}>
            {l}
          </button>
        ))}
      </div>
      {mode === "signup" && (
        <label className="fp-field">
          <span className="micro">Name</span>
          <input className="fp-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" maxLength={60} />
        </label>
      )}
      <label className="fp-field">
        <span className="micro">Email</span>
        <input className="fp-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </label>
      {mode !== "link" && (
        <label className="fp-field">
          <span className="micro">Password{mode === "signup" ? " · 8+ characters" : ""}</span>
          <input className="fp-input" type="password" required minLength={mode === "signup" ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} />
        </label>
      )}
      {msg && (
        <div className={`fp-note data ${msg.tone === "fault" ? "is-fault" : msg.tone === "valid" ? "is-valid" : ""}`} role={msg.tone === "fault" ? "alert" : "status"}>
          {msg.text}
        </div>
      )}
      <ActionButton type="submit" fullWidth disabled={busy}>
        {busy ? "Working" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send link"}
      </ActionButton>
      <div className="micro fp-secondary">
        {historyCount ? `${historyCount} sets on this device upload on sign-in.` : "Sets saved after sign-in sync to the account."}
      </div>
    </form>
  );
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" style={{ flex: "none" }}>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Profile({ user, profile, historyCount, onProfile }: { user: User; profile: Profile | null; historyCount: number; onProfile: (p: Profile) => void }) {
  const [name, setName] = useState(profile?.display_name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setName(profile?.display_name ?? ""), [profile?.display_name]);

  const saveName = async () => {
    setBusy(true);
    try {
      await saveProfile(user, { display_name: name.trim() || null });
      onProfile({ id: user.id, display_name: name.trim() || null, settings: profile?.settings ?? {} });
      setMsg("Saved");
    } catch (e) {
      setMsg(`Save failed · ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: "var(--space-6)" }}>
      <section className="stack">
        <label className="fp-field">
          <span className="micro">Name</span>
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <input className="fp-input" style={{ flex: 1 }} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            <ActionButton variant="secondary" onClick={saveName} disabled={busy || name === (profile?.display_name ?? "")}>
              Save
            </ActionButton>
          </div>
        </label>
        {msg && <div className="micro fp-secondary" role="status">{msg}</div>}
      </section>
      <section className="hist-list">
        <div className="set-row">
          <div>
            <div className="body" style={{ fontWeight: 500 }}>Email</div>
            <div className="fp-sub micro">{user.email}</div>
          </div>
        </div>
        <div className="set-row">
          <div>
            <div className="body" style={{ fontWeight: 500 }}>Saved sets</div>
            <div className="fp-sub micro">{historyCount} on this device · synced to the account</div>
          </div>
          <ActionButton variant="ghost" size="compact" href="#/history">History</ActionButton>
        </div>
      </section>
      <ActionButton variant="secondary" onClick={() => supabase().auth.signOut()}>
        Sign out
      </ActionButton>
    </div>
  );
}
