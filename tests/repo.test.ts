import { beforeEach, describe, expect, it } from "vitest";
import { PaisaDB, db, setDb } from "@/lib/db/dexie";
import { remove, restore, save } from "@/lib/db/repo";
import { ensureSeeded, startFresh } from "@/lib/db/seed";

beforeEach(() => {
  setDb(new PaisaDB(`test-${crypto.randomUUID()}`));
});

describe("repo (IndexedDB)", () => {
  it("seeds once, without queueing demo data for sync", async () => {
    await ensureSeeded();
    await ensureSeeded();
    expect(await db().categories.count()).toBe(19);
    expect(await db().transactions.count()).toBeGreaterThan(50);
    expect(await db().outbox.count()).toBe(0);
  });

  it("saves validated rows and queues them for sync", async () => {
    await ensureSeeded();
    const acc = (await db().accounts.toArray())[0];
    const cat = (await db().categories.toArray())[0];
    const t = await save("transactions", {
      type: "expense",
      amount: 25000,
      account_id: acc.id,
      to_account_id: null,
      category_id: cat.id,
      occurred_at: new Date().toISOString(),
      note: "Swiggy",
      payment_method: "upi",
      tags: [],
      recurring_rule_id: null,
    });
    expect(t.user_id).toBe("local");
    expect(await db().outbox.count()).toBe(1);
  });

  it("rejects invalid rows", async () => {
    await expect(save("budgets", { category_id: crypto.randomUUID(), amount: -5 })).rejects.toThrow();
    const same = "11111111-1111-4111-a111-111111111111";
    await expect(
      save("transactions", {
        type: "transfer",
        amount: 100,
        account_id: same,
        to_account_id: same,
        category_id: null,
        occurred_at: new Date().toISOString(),
        note: "",
        payment_method: "upi",
        tags: [],
        recurring_rule_id: null,
      }),
    ).rejects.toThrow(/different destination/);
  });

  it("soft-deletes and restores", async () => {
    const g = await save("goals", { name: "Goa", target: 100, target_date: null, icon: "plane", color: "#fff", archived: false });
    await remove("goals", g.id);
    expect((await db().goals.get(g.id))!.deleted_at).not.toBeNull();
    await restore("goals", g.id);
    expect((await db().goals.get(g.id))!.deleted_at).toBeNull();
    expect(await db().outbox.count()).toBe(3);
  });

  it("start fresh keeps categories and two empty accounts", async () => {
    await ensureSeeded();
    await startFresh();
    expect(await db().transactions.count()).toBe(0);
    expect(await db().categories.count()).toBe(19);
    expect((await db().accounts.toArray()).map((a) => a.opening_balance)).toEqual([0, 0]);
  });

  it("start fresh with sync on soft-deletes everything (so the wipe syncs) and keeps categories", async () => {
    await ensureSeeded();
    const txnCount = await db().transactions.count();
    await startFresh({ synced: true });
    const txns = await db().transactions.toArray();
    expect(txns).toHaveLength(txnCount); // tombstones, not hard deletes
    expect(txns.every((t) => t.deleted_at !== null)).toBe(true);
    expect((await db().categories.toArray()).every((c) => c.deleted_at === null)).toBe(true);
    const liveAccounts = (await db().accounts.toArray()).filter((a) => a.deleted_at === null);
    expect(liveAccounts.map((a) => a.name).sort()).toEqual(["Bank", "Cash"]);
    const queued = new Set((await db().outbox.toArray()).map((e) => e.row_id));
    expect(txns.every((t) => queued.has(t.id))).toBe(true);
  });
});
