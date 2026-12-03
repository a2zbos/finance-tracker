import { db } from "@/lib/db/dexie";
import { alive, getCurrentUser, save } from "@/lib/db/repo";
import { ensureSeeded } from "@/lib/db/seed";
import type { Transaction } from "@/lib/db/types";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { buildFromAlert, type BuildResult, type IngestContext, type IngestSource } from "./build";

/** Everything buildFromAlert needs, read from IndexedDB. */
export async function localContext(source: IngestSource, receivedAt = new Date()): Promise<IngestContext> {
  // A share can arrive before the app has finished its first boot (children's effects run first).
  if (!isSupabaseConfigured) await ensureSeeded();
  const d = db();
  const [accounts, categories, recent] = await Promise.all([
    d.accounts.toArray(),
    d.categories.toArray(),
    d.transactions.orderBy("occurred_at").reverse().limit(500).toArray(),
  ]);
  return {
    userId: getCurrentUser(),
    accounts: alive(accounts).filter((a) => !a.archived),
    categories: alive(categories),
    recent: alive(recent),
    receivedAt,
    source,
  };
}

export type LocalIngestResult =
  | (Extract<BuildResult, { ok: true }> & { status: "added" | "duplicate"; saved: Transaction })
  | Extract<BuildResult, { ok: false }>;

/** Parse a shared/pasted bank alert and save it straight to its account. Idempotent per payment. */
export async function ingestLocally(text: string, source: IngestSource = "share"): Promise<LocalIngestResult> {
  const r = buildFromAlert(text, await localContext(source));
  if (!r.ok) return r;
  const existing = await db().transactions.get(r.id);
  if (existing && existing.deleted_at === null) return { ...r, status: "duplicate", saved: existing };
  const saved = await save("transactions", { ...r.draft, id: r.id });
  return { ...r, status: "added", saved };
}
