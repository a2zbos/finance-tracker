import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/db/seed";
import type { Transaction } from "@/lib/db/types";
import { needsReview, reviewReasons, reviewedTags } from "@/lib/review";

const seed = buildSeed(new Date(2026, 11, 15, 12));
const catById = new Map(seed.categories.map((c) => [c.id, c]));
const cat = (name: string) => seed.categories.find((c) => c.name === name)!.id;
const t = (p: Partial<Transaction>) => ({ ...seed.transactions[0], tags: [], ...p }) as Transaction;

describe("review queue", () => {
  it("only flags auto-added rows the app was unsure about", () => {
    expect(reviewReasons(t({ tags: ["auto", "sms"], category_id: cat("Food & Delivery") }), catById)).toEqual([]);
    expect(reviewReasons(t({ tags: ["auto", "sms", "check-account"], category_id: cat("Food & Delivery") }), catById)).toEqual(["account"]);
    expect(reviewReasons(t({ tags: ["auto", "sms"], category_id: cat("Misc") }), catById)).toEqual(["category"]);
    expect(reviewReasons(t({ tags: ["auto", "share", "check-account"], type: "income", category_id: null }), catById)).toEqual(["account", "category"]);
    expect(reviewReasons(t({ tags: ["auto", "sms", "check-account"], type: "transfer", category_id: null }), catById)).toEqual(["account"]);
  });

  it("ignores rows a person entered or already confirmed", () => {
    expect(reviewReasons(t({ tags: [], category_id: cat("Misc") }), catById)).toEqual([]);
    expect(reviewReasons(t({ tags: ["auto", "sms", "reviewed"], category_id: null }), catById)).toEqual([]);
  });

  it("confirming clears check-account and marks reviewed once", () => {
    expect(reviewedTags(["auto", "sms", "check-account"])).toEqual(["auto", "sms", "reviewed"]);
    expect(reviewedTags(["auto", "sms", "reviewed"])).toEqual(["auto", "sms", "reviewed"]);
    expect(reviewedTags(["subscription"])).toEqual(["subscription"]);
  });

  it("lists what needs a look", () => {
    const rows = [t({ id: "a", tags: ["auto", "sms"], category_id: null }), t({ id: "b", tags: ["auto", "sms"], category_id: cat("Rent") })];
    expect(needsReview(rows, catById).map((r) => r.id)).toEqual(["a"]);
  });
});
