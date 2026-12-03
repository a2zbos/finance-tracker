import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client with the secret key (bypasses RLS). Used by the /api/ingest
 * webhook, which acts for whichever user owns the token. Never import this from client code:
 * SUPABASE_SECRET_KEY has no NEXT_PUBLIC_ prefix, so it isn't in the browser bundle anyway.
 */
let admin: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient | null {
  if (typeof window !== "undefined") throw new Error("supabaseAdmin() is server-only");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  admin ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
