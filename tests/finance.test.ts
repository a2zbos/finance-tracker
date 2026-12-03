import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/db/seed";
import {
  accountBalance,
  accountSummary,
  budgetStatuses,
  dueOccurrences,
  goalProgress,
  loggingStreak,
  materialize,
  monthlyCost,
  netWorth,
  safeToSpendToday,
  upcomingThisMonth,
} from "@/lib/finance";
import type { RecurringRule, Transaction } from "@/lib/db/types";
import { shouldApply } from "@/lib/sync/engine";

const today = new Date(2026, 11, 15, 12); // 15 Dec 2026
const seed = buildSeed(today);

const base = { user_id: "u", created_at: "", updated_at: "", deleted_at: null };
function txn(p: Partial<Transaction>): Transaction {
  return {
    ...base,
    id: crypto.randomUUID(),
    type: "expense",
    amount: 1000,
    account_id: "a",
    to_account_id: null,
    category_id: "c",
    occurred_at: today.toISOString(),
    note: "",
    payment_method: "upi",
    tags: [],
    recurring_rule_id: null,
    ...p,
  };
}
function rule(p: Partial<RecurringRule>): RecurringRule {
  return {
    ...base,
    id: "11111111-1111-4111-a111-111111111111",
    name: "Netflix",
    type: "expense",
    amount: 64900,
    category_id: null,
    account_id: "a",
    cadence: "monthly",
    next_due: "2026-10-08",
    anchor_day: null,
    active: true,
    is_subscription: true,
    auto_log: true,
    ...p,
  };
}

describe("balances", () => {
  it("applies income, expense and transfers to the right accounts", () => {
    const acc = { ...seed.accounts[0], id: "a", opening_balance: 10000 };
    const txns = [
      txn({ type: "income", amount: 5000 }),
      txn({ type: "expense", amount: 2000 }),
      txn({ type: "transfer", amount: 1000, to_account_id: "b" }),
      txn({ type: "transfer", amount: 300, account_id: "b", to_account_id: "a" }),
    ];
    expect(accountBalance(acc, txns)).toBe(10000 + 5000 - 2000 - 1000 + 300);
  });
  it("treats negative balances (loans, card dues) as liabilities", () => {
    const nw = netWorth(seed.accounts, [], []);
    expect(nw.liabilities).toBe(24000000);
    expect(nw.net).toBe(nw.assets - nw.liabilities);
  });
});

describe("account summary", () => {
  it("counts this month's money in and out, transfers included, and tracks month-end balances", () => {
    const acc = { ...seed.accounts[0], id: "a", opening_balance: 10000 };
    const lastMonth = new Date(2026, 10, 20, 12).toISOString();
    const txns = [
      txn({ type: "income", amount: 5000, occurred_at: lastMonth }),
      txn({ type: "expense", amount: 2000 }),
      txn({ type: "transfer", amount: 300, account_id: "b", to_account_id: "a" }),
      txn({ type: "expense", amount: 999, account_id: "other" }),
    ];
    const s = accountSummary(acc, txns, 3, today);
    expect(s.balance).toBe(10000 + 5000 - 2000 + 300);
    expect(s.monthIn).toBe(300);
    expect(s.monthOut).toBe(2000);
    expect(s.txns).toHaveLength(3);
    expect(s.series.map((p) => p.value)).toEqual([10000, 15000, 13300]);
    expect(s.series.map((p) => p.label)).toEqual(["Oct", "Nov", "Dec"]);
  });
});

describe("budgets", () => {
  it("flags warn at 80% and over at 100%", () => {
    const b = [
      { ...base, id: "b1", category_id: "c1", amount: 1000 },
      { ...base, id: "b2", category_id: "c2", amount: 1000 },
      { ...base, id: "b3", category_id: "c3", amount: 1000 },
    ];
    const s = budgetStatuses(b, [], [txn({ category_id: "c1", amount: 850 }), txn({ category_id: "c2", amount: 1200 })], today);
    const level = Object.fromEntries(s.map((x) => [x.budget.category_id, x.level]));
    expect(level).toEqual({ c1: "warn", c2: "over", c3: "ok" });
  });
  it("safe-to-spend never goes negative", () => {
    const b = [{ ...base, id: "b", category_id: "c", amount: 1000 }];
    expect(safeToSpendToday(b, [txn({ amount: 5000 })], [], today)).toBe(0);
  });
  it("safe-to-spend subtracts bills still due this month", () => {
    const b = [{ ...base, id: "b", category_id: "c", amount: 170000 }];
    const r = [rule({ next_due: "2026-12-20", amount: 17000 })];
    // 17 days left: 15..31 Dec
    expect(upcomingThisMonth(r, today)).toBe(17000);
    expect(safeToSpendToday(b, [], r, today)).toBe(Math.floor((170000 - 17000) / 17));
  });
});

describe("recurring", () => {
  it("materializes every missed occurrence and advances next_due", () => {
    const { txns, nextDue } = materialize(rule({}), today);
    expect(txns.map((t) => t.occurred_at.slice(0, 10))).toEqual(["2026-10-08", "2026-11-08", "2026-12-08"]);
    expect(nextDue).toBe("2027-01-08");
  });
  it("is idempotent: same rule + date gives the same ids", () => {
    const a = dueOccurrences(rule({}), today).occurrences.map((o) => o.id);
    const b = dueOccurrences(rule({}), today).occurrences.map((o) => o.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(3);
  });
  it("keeps month-end bills on their day instead of drifting to the 28th", () => {
    const r = rule({ next_due: "2027-01-31", anchor_day: 31 });
    const { txns, nextDue } = materialize(r, new Date(2027, 3, 29, 12));
    expect(txns.map((t) => t.occurred_at.slice(0, 10))).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(nextDue).toBe("2027-04-30");
  });
  it("falls back to next_due's day for rules without an anchor", () => {
    expect(materialize(rule({ next_due: "2027-01-15" }), new Date(2027, 1, 20, 12)).nextDue).toBe("2027-03-15");
  });
  it("keeps a 29 Feb yearly bill on the 29th in leap years", () => {
    const r = rule({ cadence: "yearly", next_due: "2028-02-29", anchor_day: 29 });
    expect(materialize(r, new Date(2032, 2, 1, 12)).txns.map((t) => t.occurred_at.slice(0, 10))).toEqual([
      "2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29",
    ]);
  });
  it("skips paused and manual rules", () => {
    expect(materialize(rule({ active: false }), today).txns).toHaveLength(0);
    expect(materialize(rule({ auto_log: false }), today).txns).toHaveLength(0);
  });
  it("normalizes cost per month", () => {
    expect(monthlyCost(rule({ cadence: "yearly", amount: 120000 }))).toBe(10000);
    expect(monthlyCost(rule({ cadence: "weekly", amount: 1200 }))).toBe(5200);
  });
});

describe("goals and streaks", () => {
  it("projects months to go from recent pace", () => {
    const g = { ...base, id: "g", name: "Bike", target: 100000, target_date: null, icon: "bike", color: "#fff", archived: false };
    const c = [1, 2, 3].map((i) => ({
      ...base,
      id: `c${i}`,
      goal_id: "g",
      amount: 10000,
      occurred_at: new Date(2026, 12 - i, 1).toISOString(),
      note: "",
    }));
    const p = goalProgress(g, c, today);
    expect(p.saved).toBe(30000);
    expect(p.monthsToGo).toBe(7);
  });
  it("counts consecutive logging days", () => {
    const days = [0, 1, 2, 4].map((d) => txn({ occurred_at: new Date(2026, 11, 15 - d, 10).toISOString() }));
    expect(loggingStreak(days, today)).toBe(3);
  });
});

describe("sync merge", () => {
  it("last write wins", () => {
    const older = { ...base, id: "x", updated_at: "2026-12-01T00:00:00Z" };
    const newer = { ...base, id: "x", updated_at: "2026-12-02T00:00:00Z" };
    expect(shouldApply(undefined, older)).toBe(true);
    expect(shouldApply(older, newer)).toBe(true);
    expect(shouldApply(newer, older)).toBe(false);
    expect(shouldApply(newer, newer)).toBe(false);
  });
});
