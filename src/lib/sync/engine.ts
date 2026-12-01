import type { RealtimeChannel } from "@supabase/supabase-js";
import { db, getMeta, setMeta } from "@/lib/db/dexie";
import { getCurrentUser, onLocalWrite } from "@/lib/db/repo";
import { TABLES, type BaseRow, type TableName } from "@/lib/db/types";
import { supabase } from "@/lib/supabase/client";

export type SyncState =
  | { status: "local" } // Supabase not configured
  | { status: "offline"; pending: number }
  | { status: "syncing"; pending: number }
  | { status: "synced"; at: string }
  | { status: "error"; pending: number; message: string };

/** Last-write-wins: keep the incoming row only if it is newer. */
export function shouldApply(local: BaseRow | undefined, incoming: BaseRow) {
  return !local || incoming.updated_at > local.updated_at;
}

type Listener = (s: SyncState) => void;

class SyncEngine {
  private state: SyncState = { status: "local" };
  private listeners = new Set<Listener>();
  private channel: RealtimeChannel | null = null;
  private running = false;
  private again = false;
  private retryMs = 1000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private started = false;

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private set(s: SyncState) {
    this.state = s;
    this.listeners.forEach((fn) => fn(s));
  }

  /** Call once after sign-in. No-op in local mode. */
  start() {
    const sb = supabase();
    if (!sb || this.started) return;
    this.started = true;
    onLocalWrite(() => this.schedule(150));
    window.addEventListener("online", () => this.schedule(0));
    window.addEventListener("offline", () => this.pendingCount().then((p) => this.set({ status: "offline", pending: p })));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.schedule(0);
    });

    // Other device wrote something → pull. One channel, all tables, filtered by user via RLS.
    this.channel = sb.channel(`user:${getCurrentUser()}`);
    for (const table of TABLES) {
      this.channel.on("postgres_changes", { event: "*", schema: "public", table }, () => this.schedule(250));
    }
    this.channel.subscribe();
    this.schedule(0);
  }

  stop() {
    this.channel?.unsubscribe();
    this.channel = null;
    this.started = false;
  }

  /** Manual trigger (pull-to-refresh). */
  now() {
    this.schedule(0);
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), ms);
  }

  private async pendingCount() {
    return db().outbox.count();
  }

  private async run() {
    if (!supabase()) return;
    if (this.running) {
      this.again = true;
      return;
    }
    if (!navigator.onLine) {
      this.set({ status: "offline", pending: await this.pendingCount() });
      return;
    }
    this.running = true;
    try {
      this.set({ status: "syncing", pending: await this.pendingCount() });
      await this.initialPush();
      await this.push();
      await this.pull();
      this.retryMs = 1000;
      this.set({ status: "synced", at: new Date().toISOString() });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.set({ status: "error", pending: await this.pendingCount(), message });
      this.schedule(this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 60_000);
    } finally {
      this.running = false;
      if (this.again) {
        this.again = false;
        this.schedule(0);
      }
    }
  }

  /** First connection: claim local rows for this user and queue them all. */
  private async initialPush() {
    if (await getMeta<boolean>("initial_push_done")) return;
    const user = getCurrentUser();
    const now = new Date().toISOString();
    for (const name of TABLES) {
      const t = this.table(name);
      const rows = await t.toArray();
      await db().transaction("rw", t, db().outbox, async () => {
        for (const r of rows) {
          await t.put({ ...r, user_id: user });
          await db().outbox.add({ table: name, row_id: r.id, queued_at: now });
        }
      });
    }
    await setMeta("initial_push_done", true);
  }

  private async push() {
    const sb = supabase()!;
    const entries = await db().outbox.orderBy("seq").toArray();
    if (!entries.length) return;
    const byTable = new Map<TableName, Set<string>>();
    for (const e of entries) {
      if (!byTable.has(e.table)) byTable.set(e.table, new Set());
      byTable.get(e.table)!.add(e.row_id);
    }
    // Parents before children so foreign keys hold.
    for (const name of TABLES) {
      const ids = byTable.get(name);
      if (!ids) continue;
      const rows = (await this.table(name).bulkGet([...ids])).filter((r): r is NonNullable<typeof r> => !!r);
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from(name).upsert(rows.slice(i, i + 500), { onConflict: "id" });
        if (error) throw new Error(`${name}: ${error.message}`);
      }
    }
    const maxSeq = entries[entries.length - 1].seq!;
    await db().outbox.where("seq").belowOrEqual(maxSeq).delete();
  }

  private async pull() {
    const sb = supabase()!;
    for (const name of TABLES) {
      const key = `pulled_at:${name}`;
      const since = (await getMeta<string>(key)) ?? "1970-01-01T00:00:00Z";
      // Small overlap guards against rows committed slightly out of timestamp order.
      let cursor = new Date(new Date(since).getTime() - 10_000).toISOString();
      for (;;) {
        const { data, error } = await sb
          .from(name)
          .select("*")
          .gt("updated_at", cursor)
          .order("updated_at", { ascending: true })
          .limit(1000);
        if (error) throw new Error(`${name}: ${error.message}`);
        if (!data?.length) break;
        const t = this.table(name);
        await db().transaction("rw", t, async () => {
          for (const row of data as BaseRow[]) {
            if (shouldApply(await t.get(row.id), row)) await t.put(row);
          }
        });
        cursor = (data[data.length - 1] as BaseRow).updated_at;
        if (data.length < 1000) break;
      }
      await setMeta(key, cursor);
    }
  }

  private table(name: TableName) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (db() as any)[name] as import("dexie").Table<BaseRow & Record<string, unknown>, string>;
  }
}

export const syncEngine = new SyncEngine();
