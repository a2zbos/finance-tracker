import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/db/seed";
import type { Transaction } from "@/lib/db/types";
import { handleIngest, type IngestStore } from "@/lib/ingest/server";
import { hashToken, newToken } from "@/lib/ingest/token";

const seed = buildSeed(new Date(2026, 11, 15, 12));
const bank = { ...seed.accounts.find((a) => a.kind === "bank")!, last4: ["1234"] };
const now = new Date("2026-12-15T09:00:00Z");
const SMS = "Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 15/12/26 Ref 633512345678";

async function fakeStore() {
  const token = newToken();
  const hash = await hashToken(token);
  const rows = new Map<string, Transaction>();
  let touched = 0;
  const store: IngestStore = {
    userForTokenHash: async (h) => (h === hash ? "user-1" : null),
    touchToken: async () => void touched++,
    context: async () => ({ accounts: [bank], categories: seed.categories, recent: [] }),
    insertIfNew: async (row) => (rows.has(row.id) ? false : (rows.set(row.id, row), true)),
  };
  return { token, store, rows, touched: () => touched };
}

const post = (body: BodyInit, headers: Record<string, string>, url = "https://app.test/api/ingest") =>
  new Request(url, { method: "POST", body, headers });

describe("POST /api/ingest", () => {
  it("adds the transaction for the token's owner, once", async () => {
    const f = await fakeStore();
    const req = () => post(JSON.stringify({ text: SMS }), { authorization: `Bearer ${f.token}`, "content-type": "application/json" });
    const res = await handleIngest(req(), f.store, now);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "added", matched: true });
    const [row] = f.rows.values();
    expect(row).toMatchObject({ user_id: "user-1", account_id: bank.id, amount: 25000, note: "Swiggy", tags: ["auto", "sms"] });

    const again = await handleIngest(req(), f.store, now);
    expect(await again.json()).toMatchObject({ status: "duplicate" });
    expect(f.rows.size).toBe(1);
    expect(f.touched()).toBe(2);
  });

  it("accepts plain text and the token as a query param, and marks email sources", async () => {
    const f = await fakeStore();
    const res = await handleIngest(post(SMS, { "content-type": "text/plain" }, `https://app.test/api/ingest?token=${f.token}`), f.store, now);
    expect(await res.json()).toMatchObject({ status: "added" });

    const mail = await handleIngest(
      post(JSON.stringify({ message: SMS.replace("633512345678", "633512340000"), source: "email" }), {
        authorization: `Bearer ${f.token}`,
        "content-type": "application/json",
      }),
      f.store,
      now,
    );
    expect(await mail.json()).toMatchObject({ status: "added" });
    expect([...f.rows.values()].map((r) => r.tags[1])).toEqual(["sms", "email"]);
  });

  it("rejects missing or wrong tokens", async () => {
    const f = await fakeStore();
    expect((await handleIngest(post(SMS, {}), f.store, now)).status).toBe(401);
    expect((await handleIngest(post(SMS, { authorization: "Bearer psa_nope" }), f.store, now)).status).toBe(401);
    expect(f.rows.size).toBe(0);
  });

  it("answers 200 'ignored' for messages that aren't transactions", async () => {
    const f = await fakeStore();
    const res = await handleIngest(post("482913 is your OTP. Do not share.", { authorization: `Bearer ${f.token}` }), f.store, now);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ignored", reason: "OTP message" });
  });

  it("is unavailable without Supabase", async () => {
    expect((await handleIngest(post(SMS, {}), null, now)).status).toBe(503);
  });
});
