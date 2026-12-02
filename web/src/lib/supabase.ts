/**
 * Supabase client for accounts and cloud history. The URL and publishable key
 * are public by design (row-level security protects the data); env vars
 * override them for other environments.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://lbwqdgoiuluawefnmdqq.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_GFG27wUgeYbVT-WOSj78CA_2K3w0Lbj";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  client ??= createClient(URL, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
  });
  return client;
}
