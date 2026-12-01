import { db } from "./db/dexie";
import { alive, save } from "./db/repo";
import { materialize } from "./finance";
import { isSupabaseConfigured } from "./supabase/client";

/**
 * Log auto-log recurring items that came due since the last open. Idempotent (deterministic ids).
 * Local mode only: once Supabase is connected, the pg_cron job in the migration is the single
 * writer, and devices receive those rows through sync.
 */
export async function catchUpRecurring(today = new Date()) {
  if (isSupabaseConfigured) return 0;
  const rules = alive(await db().recurring_rules.toArray());
  let logged = 0;
  for (const rule of rules) {
    const { txns, nextDue } = materialize(rule, today);
    if (!txns.length) continue;
    for (const t of txns) {
      if (await db().transactions.get(t.id)) continue;
      await save("transactions", t);
      logged++;
    }
    await save("recurring_rules", { ...rule, next_due: nextDue });
  }
  return logged;
}
