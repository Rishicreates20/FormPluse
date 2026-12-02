/**
 * Cloud history in Supabase. The app stays local-first: sets are always saved
 * to this browser, and when someone is signed in they are also written to the
 * exercise_sets and form_events tables (row-level security keeps each
 * account's rows private). Signing in merges both ways by the set's local id.
 */
import type { Session, User } from "@supabase/supabase-js";
import type { ExerciseId } from "./exercises";
import { loadHistory, replaceHistory, type SetRecord } from "./history";
import type { Settings } from "./settings";
import { supabase } from "./supabase";

export interface Profile {
  id: string;
  display_name: string | null;
  settings: Partial<Settings>;
}

interface SetRow {
  id: string;
  client_id: string;
  exercise: ExerciseId;
  set_number: number;
  source: "camera" | "file";
  file_name: string | null;
  camera_view: "side" | "front" | null;
  started_at: string;
  duration_sec: number;
  valid_reps: number;
  partial_reps: number;
  form_score: number | null;
  avg_rom_deg: number | null;
  avg_tempo_sec: number | null;
  time_under_tension_sec: number;
  summary: SetRecord["summary"];
  timeline: SetRecord["timeline"] | null;
  miscounts: SetRecord["miscounts"];
}

function toRow(rec: SetRecord, userId: string) {
  const s = rec.summary;
  return {
    user_id: userId,
    client_id: rec.id,
    exercise: rec.exercise,
    set_number: rec.setNumber ?? 1,
    source: rec.source,
    file_name: rec.fileName ?? null,
    camera_view: rec.view ?? null,
    started_at: new Date(rec.createdAt).toISOString(),
    duration_sec: rec.durationS,
    valid_reps: s.valid_reps,
    partial_reps: s.partial_reps,
    form_score: s.form_score == null ? null : Math.round(s.form_score),
    avg_rom_deg: s.avg_rom_deg,
    avg_tempo_sec: s.avg_tempo_sec,
    time_under_tension_sec: s.time_under_tension_sec,
    summary: s,
    timeline: rec.timeline ?? null,
    miscounts: rec.miscounts,
  };
}

function fromRow(r: SetRow): SetRecord {
  return {
    id: r.client_id,
    exercise: r.exercise,
    createdAt: new Date(r.started_at).getTime(),
    durationS: r.duration_sec,
    source: r.source,
    fileName: r.file_name ?? undefined,
    view: r.camera_view ?? undefined,
    setNumber: r.set_number,
    summary: r.summary,
    miscounts: r.miscounts ?? [],
    timeline: r.timeline ?? undefined,
    synced: true,
  };
}

const severityOf = (code: string, sev: string) =>
  code === "SHALLOW_DEPTH" || code.startsWith("INCOMPLETE") || sev === "WARNING" ? "warn" : "fault";

/** Write one set and its form events. Returns false if not signed in or on error. */
export async function pushSet(rec: SetRecord, user: User): Promise<boolean> {
  const db = supabase();
  const { data, error } = await db
    .from("exercise_sets")
    .upsert(toRow(rec, user.id), { onConflict: "user_id,client_id" })
    .select("id")
    .single();
  if (error || !data) {
    console.warn("FormPulse: couldn't save set to the cloud", error);
    return false;
  }
  const setId = (data as { id: string }).id;
  await db.from("form_events").delete().eq("set_id", setId);
  const events = rec.summary.form_events.map((e) => ({
    set_id: setId,
    user_id: user.id,
    rep_number: e.rep_number,
    fault_code: e.fault_code,
    severity: severityOf(e.fault_code, e.severity),
    timestamp_ms: Math.max(0, Math.round(e.timestamp_ms)),
  }));
  if (events.length) {
    const { error: evErr } = await db.from("form_events").insert(events);
    if (evErr) console.warn("FormPulse: couldn't save form events", evErr);
  }
  return true;
}

/**
 * Merge this browser's history with the account's: upload local sets the
 * cloud lacks, download the rest. Returns the merged list (newest first).
 */
export async function syncHistory(user: User): Promise<SetRecord[]> {
  const db = supabase();
  const { data, error } = await db.from("exercise_sets").select("*").order("started_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  const remote = (data as SetRow[]).map(fromRow);
  const remoteIds = new Set(remote.map((r) => r.id));
  const local = loadHistory();
  const toPush = local.filter((r) => !remoteIds.has(r.id));
  for (const r of toPush) await pushSet(r, user);
  const merged = new Map<string, SetRecord>();
  for (const r of local) merged.set(r.id, { ...r, synced: remoteIds.has(r.id) || toPush.includes(r) });
  for (const r of remote) merged.set(r.id, r);
  const list = [...merged.values()].sort((a, b) => b.createdAt - a.createdAt);
  replaceHistory(list);
  return list;
}

export async function deleteCloudHistory(): Promise<void> {
  const { data } = await supabase().auth.getUser();
  if (!data.user) return;
  const { error } = await supabase().from("exercise_sets").delete().eq("user_id", data.user.id);
  if (error) throw new Error(error.message);
}

export async function loadProfile(user: User): Promise<Profile | null> {
  const { data } = await supabase().from("profiles").select("id, display_name, settings").eq("id", user.id).maybeSingle();
  return (data as Profile | null) ?? null;
}

export async function saveProfile(user: User, patch: Partial<Pick<Profile, "display_name" | "settings">>) {
  const { error } = await supabase()
    .from("profiles")
    .upsert({ id: user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export type AuthState = { session: Session | null; ready: boolean };

/**
 * A failed Google or email-link sign-in comes back as ?error_description=...
 * Read it once (and tidy the address bar) so the sign-in page can show it.
 */
let redirectError: string | null | undefined;
export function takeAuthRedirectError(): string | null {
  if (redirectError === undefined) {
    redirectError = null;
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search);
      const h = window.location.hash.startsWith("#error") ? new URLSearchParams(window.location.hash.slice(1)) : null;
      const raw = q.get("error_description") ?? q.get("error") ?? h?.get("error_description") ?? h?.get("error") ?? null;
      if (raw) {
        redirectError = friendlyAuthError(raw);
        window.history.replaceState(null, "", "/#/account");
      }
    }
  }
  const e = redirectError;
  redirectError = null;
  return e;
}

export function friendlyAuthError(raw: string): string {
  if (/provider is not enabled|unsupported provider/i.test(raw)) return "Google sign-in isn't switched on yet · Use email for now";
  if (/access_denied|cancel/i.test(raw)) return "Sign-in was cancelled";
  if (/expired|invalid/i.test(raw)) return "That link has expired · Request a new one";
  if (/flow state|code verifier/i.test(raw)) return "Open the link in the browser you requested it from";
  return raw;
}

export const siteUrl = () => (typeof window === "undefined" ? undefined : window.location.origin + "/");
