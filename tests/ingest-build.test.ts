import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/db/seed";
import { buildFromAlert, occurredAt, type IngestContext } from "@/lib/ingest/build";
import type { ParsedAlert } from "@/lib/ingest/parse";

const seed = buildSeed(new Date(2026, 11, 15, 12));
const hdfc = { ...seed.accounts.find((a) => a.kind === "bank")!, last4: ["1234"] };
const card = { ...seed.accounts.find((a) => a.kind === "credit_card")!, last4: ["5566"] };
const cash = seed.accounts.find((a) => a.kind === "cash")!;
const cat = (name: string) => seed.categories.find((c) => c.name === name)!.id;

// 15 Dec 2026, 14:30 IST
const receivedAt = new Date("2026-12-15T09:00:00Z");
function ctx(p: Partial<IngestContext> = {}): IngestContext {
  return { userId: "u1", accounts: [hdfc, card, cash], categories: seed.categories, recent: [], receivedAt, source: "sms", ...p };
}
function build(text: string, p?: Partial<IngestContext>) {
  const r = buildFromAlert(text, ctx(p));
  if (!r.ok) throw new Error(r.reason);
  return r;
}

describe("buildFromAlert", () => {
  it("matches the account by its last digits and guesses the category from the merchant", () => {
    const r = build("Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 15/12/26 Ref 633512345678");
    expect(r.matched).toBe(true);
    expect(r.draft).toMatchObject({ type: "expense", amount: 25000, account_id: hdfc.id, category_id: cat("Food & Delivery"), note: "Swiggy", payment_method: "upi" });
    expect(r.draft.tags).toEqual(["auto", "sms"]);
  });

  it("sends card spends to the credit card account", () => {
    const r = build("Rs.799.00 spent on your HDFC Credit Card ending 5566 at NETFLIX on 15/12/26.");
    expect(r.draft).toMatchObject({ account_id: card.id, category_id: cat("Subscriptions") });
  });

  it("reuses the category you picked last time for the same payee", () => {
    const r = build("Sent Rs.300.00 From HDFC Bank A/C *1234 To RAMESH KIRANA On 15/12/26 Ref 633599990000", {
      recent: [{ type: "expense", note: "Ramesh Kirana", category_id: cat("Groceries"), tags: [] }],
    });
    expect(r.draft.category_id).toBe(cat("Groceries"));
  });

  it("doesn't learn from its own unconfirmed guesses, only from confirmed ones", () => {
    const sms = "Sent Rs.300.00 From HDFC Bank A/C *1234 To RAMESH KIRANA On 15/12/26 Ref 633599990001";
    const guess = { type: "expense" as const, note: "Ramesh Kirana", category_id: cat("Shopping"), tags: ["auto", "sms"] };
    expect(build(sms, { recent: [guess] }).draft.category_id).toBe(cat("Misc"));
    expect(build(sms, { recent: [{ ...guess, tags: ["auto", "sms", "reviewed"] }] }).draft.category_id).toBe(cat("Shopping"));
  });

  it("falls back to the main bank account and flags it when no digits match", () => {
    const r = build("Sent Rs.100.00 From Some Bank A/C *9999 To CHAI POINT On 15/12/26 Ref 633511112222");
    expect(r.matched).toBe(false);
    expect(r.draft.account_id).toBe(hdfc.id);
    expect(r.draft.tags).toContain("check-account");
    expect(r.draft.category_id).toBe(cat("Misc"));
  });

  it("books an ATM withdrawal as a transfer into Cash", () => {
    const r = build("Rs.2000.00 withdrawn at ATM S1AW000123 from A/c XX1234 on 15-12-26. Avl Bal Rs.15,234.00");
    expect(r.draft).toMatchObject({ type: "transfer", account_id: hdfc.id, to_account_id: cash.id, category_id: null });
  });

  it("gives the SMS and the email for one payment the same id", () => {
    const sms = build("Sent Rs.640.00 From HDFC Bank A/C *1234 To BLINKIT On 15/12/26 Ref 634012345678");
    const mail = build(
      "Dear Customer, Rs.640.00 has been debited from account **1234 to VPA blinkit.payu@hdfcbank BLINKIT on 15-12-26. Your UPI transaction reference number is 634012345678.",
      { source: "email" },
    );
    expect(mail.id).toBe(sms.id);
    expect(build("Sent Rs.640.00 From HDFC Bank A/C *1234 To BLINKIT On 15/12/26 Ref 634012345678", { userId: "u2" }).id).not.toBe(sms.id);
  });

  it("explains why a message was skipped", () => {
    expect(buildFromAlert("123456 is your OTP for txn of Rs 2,000.00", ctx())).toEqual({ ok: false, reason: "OTP message" });
    expect(buildFromAlert("Sent Rs.10 to X on 15/12/26", ctx({ accounts: [] }))).toEqual({ ok: false, reason: "add an account first" });
  });

  it("produces rows that pass the transaction schema", async () => {
    const { schemas } = await import("@/lib/db/types");
    const r = build("Money Received - INR 1,200.00 in HDFC Bank A/c xx1234 on 15-12-26 by A/c linked to VPA priya.k@oksbi (UPI Ref No 634112340000).");
    const row = { ...r.draft, id: r.id, user_id: "u1", created_at: "", updated_at: "", deleted_at: null };
    expect(() => schemas.transactions.parse(row)).not.toThrow();
    expect(r.draft).toMatchObject({ type: "income", note: "priya.k@oksbi", category_id: null });
  });
});

describe("occurredAt", () => {
  const alert = (date: string | null, time: string | null): ParsedAlert => ({
    type: "expense", amount: 1, last4: null, counterparty: null, ref: null, method: "upi", card: false, atm: false, date, time,
  });

  it("uses the printed IST date and time", () => {
    expect(occurredAt(alert("2026-12-15", "13:45:10"), receivedAt)).toBe("2026-12-15T08:15:10.000Z");
  });
  it("uses the arrival time when the alert is from today and has no time", () => {
    expect(occurredAt(alert("2026-12-15", null), receivedAt)).toBe(receivedAt.toISOString());
  });
  it("uses noon IST for an earlier day without a time", () => {
    expect(occurredAt(alert("2026-12-13", null), receivedAt)).toBe("2026-12-13T06:30:00.000Z");
  });
  it("ignores dates that are clearly misread", () => {
    expect(occurredAt(alert("2026-03-01", null), receivedAt)).toBe(receivedAt.toISOString());
    expect(occurredAt(alert("2027-01-20", null), receivedAt)).toBe(receivedAt.toISOString());
  });
});
