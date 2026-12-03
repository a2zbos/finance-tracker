import type { Category, Transaction } from "./db/types";

/**
 * Review queue for auto-added transactions (bank SMS/email). Only the uncertain ones need a
 * look, so automation stays hands-free when it's confident:
 * - "account": no account matched the digits in the alert (tagged `check-account`)
 * - "category": no category, or only the Misc fallback
 * Confirming adds the `reviewed` tag. Tags sync like any other field, so no schema change.
 */
export type ReviewReason = "account" | "category";

const isAuto = (tags: string[]) => tags.includes("auto");

export function reviewReasons(t: Pick<Transaction, "tags" | "type" | "category_id">, catById: Map<string, Category>): ReviewReason[] {
  if (!isAuto(t.tags) || t.tags.includes("reviewed")) return [];
  const out: ReviewReason[] = [];
  if (t.tags.includes("check-account")) out.push("account");
  if (t.type !== "transfer" && (!t.category_id || catById.get(t.category_id)?.name.toLowerCase() === "misc")) out.push("category");
  return out;
}

export function needsReview(txns: Transaction[], catById: Map<string, Category>) {
  return txns.filter((t) => reviewReasons(t, catById).length > 0);
}

/** Tags after a person has looked at it (confirmed in the queue, or edited in the add sheet). */
export function reviewedTags(tags: string[]): string[] {
  if (!isAuto(tags)) return tags;
  return [...tags.filter((x) => x !== "check-account" && x !== "reviewed"), "reviewed"];
}

/** Whether a row can teach the category for its payee: anything a person entered or confirmed. */
export function trustworthy(t: Pick<Transaction, "tags">) {
  return !isAuto(t.tags) || t.tags.includes("reviewed");
}
