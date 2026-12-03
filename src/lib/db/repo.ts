import { db } from "./dexie";
import { schemas, type Draft, type RowOf, type TableName } from "./types";
import { nowIso, uid } from "@/lib/utils";

export const LOCAL_USER = "local";

let currentUser = LOCAL_USER;
export function setCurrentUser(id: string) {
  currentUser = id;
}
export function getCurrentUser() {
  return currentUser;
}

type Listener = () => void;
const listeners = new Set<Listener>();
/** Sync engine subscribes to learn about new local writes. */
export function onLocalWrite(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  listeners.forEach((fn) => fn());
}

// Dexie's generic Table typing is per-table; we index dynamically here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: TableName) => (db() as any)[name] as import("dexie").Table<any, string>;

/** Create or update a row. Validates, stamps base columns, queues for sync. */
export async function save<T extends TableName>(name: T, draft: Draft<T> & Partial<RowOf<T>>): Promise<RowOf<T>> {
  const t = table(name);
  const now = nowIso();
  const existing = draft.id ? await t.get(draft.id) : undefined;
  const row = {
    ...existing,
    ...draft,
    id: draft.id ?? uid(),
    user_id: existing?.user_id ?? currentUser,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    deleted_at: null,
  };
  const parsed = schemas[name].parse(row) as RowOf<T>;
  await db().transaction("rw", t, db().outbox, async () => {
    await t.put(parsed);
    await db().outbox.add({ table: name, row_id: parsed.id, queued_at: now });
  });
  notify();
  return parsed;
}

/** Soft delete (so other devices learn about it). */
export async function remove(name: TableName, id: string) {
  const t = table(name);
  const now = nowIso();
  await db().transaction("rw", t, db().outbox, async () => {
    const row = await t.get(id);
    if (!row) return;
    await t.put({ ...row, deleted_at: now, updated_at: now });
    await db().outbox.add({ table: name, row_id: id, queued_at: now });
  });
  notify();
}

/** Soft-delete every live row in these tables in one transaction, so the wipe syncs to other devices. */
export async function removeAll(names: TableName[]) {
  const now = nowIso();
  const tables = names.map(table);
  await db().transaction("rw", [...tables, db().outbox], async () => {
    for (const [i, t] of tables.entries()) {
      const rows = (await t.toArray()).filter((r) => r.deleted_at === null);
      if (!rows.length) continue;
      await t.bulkPut(rows.map((r) => ({ ...r, deleted_at: now, updated_at: now })));
      await db().outbox.bulkAdd(rows.map((r) => ({ table: names[i], row_id: r.id, queued_at: now })));
    }
  });
  notify();
}

/** Undo a soft delete. */
export async function restore(name: TableName, id: string) {
  const t = table(name);
  const now = nowIso();
  await db().transaction("rw", t, db().outbox, async () => {
    const row = await t.get(id);
    if (!row) return;
    await t.put({ ...row, deleted_at: null, updated_at: now });
    await db().outbox.add({ table: name, row_id: id, queued_at: now });
  });
  notify();
}

export function alive<T extends { deleted_at: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => r.deleted_at === null);
}
