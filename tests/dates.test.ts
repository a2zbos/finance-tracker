import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inMonth, monthOf } from "@/lib/dates";
import { monthTotals } from "@/lib/finance";
import type { Transaction } from "@/lib/db/types";

// Month bucketing must use local time. Pin an east-of-UTC zone so the test means something anywhere.
const prevTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Kolkata";
});
afterAll(() => {
  process.env.TZ = prevTz;
});

describe("month bucketing (IST)", () => {
  it("puts an expense logged at 02:00 on 1 Dec into December, not November", () => {
    const iso = new Date(2026, 11, 1, 2, 0).toISOString(); // 2026-11-30T20:30:00.000Z
    expect(iso.startsWith("2026-11")).toBe(true);
    expect(monthOf(iso)).toBe("2026-12");
    expect(inMonth(iso, new Date(2026, 11, 15))).toBe(true);
    expect(inMonth(iso, new Date(2026, 10, 15))).toBe(false);

    const t = { type: "expense", amount: 5000, occurred_at: iso } as Transaction;
    expect(monthTotals([t], new Date(2026, 11, 15)).expense).toBe(5000);
  });
});
