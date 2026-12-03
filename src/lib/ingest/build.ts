import type { Account, Category, Draft, Transaction } from "@/lib/db/types";
import { trustworthy } from "@/lib/review";
import { deterministicId } from "@/lib/utils";
import { parseBankAlert, type ParsedAlert } from "./parse";

/**
 * Turns a bank alert into a transaction for one of the user's accounts.
 * Shared by the webhook (server, Supabase) and share/paste (browser, IndexedDB).
 */

export type IngestSource = "sms" | "email" | "share" | "paste";

export type IngestContext = {
  /** Namespaces dedupe ids per user (server). Use any constant on a single-user device. */
  userId: string;
  accounts: Account[]; // live, not archived
  categories: Category[]; // live
  /** Recent transactions, newest first: used to reuse the category you picked last time. */
  recent: Pick<Transaction, "type" | "note" | "category_id" | "tags">[];
  receivedAt: Date;
  /** Offset of the bank's clock from UTC, in minutes. Indian banks print IST: 330. */
  tzOffsetMinutes?: number;
  source: IngestSource;
};

export type BuildResult =
  | {
      ok: true;
      id: string;
      draft: Draft<"transactions">;
      account: Account;
      /** False when no account matched the digits in the message and we fell back to a default. */
      matched: boolean;
      alert: ParsedAlert;
    }
  | { ok: false; reason: string };

const KEYWORDS: [string, RegExp][] = [
  ["Food & Delivery", /swiggy|zomato|eatsure|domino|pizza|mcdonald|kfc|burger|cafe|restaurant|starbucks|chaayos|biryani|haldiram/i],
  ["Groceries", /blinkit|zepto|bigbasket|instamart|dmart|grocer|jiomart|more retail|nature.?s basket|reliance fresh|swiggy instamart/i],
  ["Travel", /irctc|makemytrip|goibibo|cleartrip|indigo|air ?india|vistara|akasa|\boyo\b|airbnb|booking\.com|redbus|ixigo/i],
  ["Transport", /\buber\b|\bola\b|olacabs|rapido|namma yatri|metro|petrol|fuel|hpcl|bpcl|indian ?oil|iocl|fastag|parking/i],
  ["Subscriptions", /netflix|spotify|hotstar|prime ?video|youtube|apple\.com|icloud|google ?play|\bjio\b|airtel|vodafone|\bvi\b|act fibernet|bsnl/i],
  ["Gym & Health", /cult\.?fit|\bcult\b|gym|pharm|apollo|\b1mg\b|netmeds|hospital|clinic|practo|medplus/i],
  ["Going Out", /bookmyshow|\bpvr\b|inox|district|\bpub\b|\bbar\b|brew/i],
  ["Shopping", /amazon|flipkart|myntra|ajio|meesho|nykaa|croma|reliance digital|decathlon|ikea|tata ?cliq/i],
  ["Education", /udemy|coursera|byju|unacademy|school|college|university/i],
  ["EMI & Loans", /\bemi\b|\bloan\b|bajaj ?fin/i],
  ["Rent", /\brent\b|nobroker/i],
  ["Salary", /salary|\bsal\b|payroll/i],
  ["Refunds", /refund|reversal|reversed|cashback/i],
  ["Interest & Dividends", /interest|dividend|\bint\.? ?pd\b/i],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9@]/g, "");

/** "SWIGGY LTD" → "Swiggy Ltd"; leaves VPAs and mixed case alone. */
function pretty(s: string) {
  if (s.includes("@") || s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function digitsMatch(a: string, b: string) {
  return a.length >= 3 && b.length >= 3 && (a.endsWith(b) || b.endsWith(a));
}

export function matchAccount(alert: ParsedAlert, accounts: Account[]): { account: Account | null; matched: boolean } {
  if (alert.last4) {
    const hits = accounts.filter((a) => a.last4.some((d) => digitsMatch(d, alert.last4!)));
    if (hits.length) {
      const pref = hits.find((a) => (alert.card ? a.kind === "credit_card" : a.kind !== "credit_card"));
      return { account: pref ?? hits[0], matched: true };
    }
  }
  const fallback =
    (alert.card && accounts.find((a) => a.kind === "credit_card")) ||
    accounts.find((a) => a.kind === "bank") ||
    accounts.find((a) => a.kind !== "loan") ||
    null;
  return { account: fallback, matched: false };
}

export function guessCategory(
  type: "expense" | "income",
  counterparty: string | null,
  categories: Category[],
  recent: IngestContext["recent"],
): string | null {
  const mine = categories.filter((c) => c.kind === type);
  if (counterparty) {
    const key = norm(counterparty);
    // Learn only from what a person chose: an unconfirmed guess shouldn't teach itself.
    const seen = recent.find((t) => t.type === type && t.category_id && trustworthy(t) && norm(t.note) === key);
    if (seen && mine.some((c) => c.id === seen.category_id)) return seen.category_id;
    for (const [name, re] of KEYWORDS) {
      if (!re.test(counterparty)) continue;
      const c = mine.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (c) return c.id;
    }
  }
  return type === "expense" ? (mine.find((c) => c.name.toLowerCase() === "misc")?.id ?? null) : null;
}

/** When it happened: the alert's own date/time (IST) if sane, else when we received it. */
export function occurredAt(alert: ParsedAlert, receivedAt: Date, tzOffsetMinutes = 330): string {
  if (!alert.date) return receivedAt.toISOString();
  const shift = tzOffsetMinutes * 60_000;
  const receivedLocal = new Date(receivedAt.getTime() + shift).toISOString();
  const time = alert.time ?? (alert.date === receivedLocal.slice(0, 10) ? receivedLocal.slice(11, 19) : "12:00:00");
  const at = Date.parse(`${alert.date}T${time}Z`) - shift;
  const DAY = 86_400_000;
  // A misread date (or a very late forward) shouldn't land a transaction months away.
  if (Number.isNaN(at) || at > receivedAt.getTime() + DAY || at < receivedAt.getTime() - 60 * DAY) return receivedAt.toISOString();
  return new Date(at).toISOString();
}

/** Same payment, same id: the SMS and the email for one UPI payment collapse into one row. */
export function dedupeKey(alert: ParsedAlert, text: string, userId: string) {
  if (alert.ref) return `alert:${userId}:ref:${alert.ref}`;
  if (alert.date && alert.time) return `alert:${userId}:${alert.type}:${alert.amount}:${alert.last4 ?? ""}:${alert.date}T${alert.time}`;
  return `alert:${userId}:text:${text.replace(/\s+/g, " ").trim().toLowerCase()}`;
}

export function buildFromAlert(text: string, ctx: IngestContext): BuildResult {
  const parsed = parseBankAlert(text);
  if (!parsed.ok) return parsed;
  const alert = parsed.alert;
  const accounts = ctx.accounts.filter((a) => !a.archived);
  const { account, matched } = matchAccount(alert, accounts);
  if (!account) return { ok: false, reason: "add an account first" };

  const cash = accounts.find((a) => a.kind === "cash" && a.id !== account.id);
  const asTransfer = alert.atm && !!cash;
  const note = pretty(alert.counterparty ?? (alert.type === "income" ? "Money received" : "Payment"));
  const tags = ["auto", ctx.source, ...(matched ? [] : ["check-account"])];

  const draft: Draft<"transactions"> = {
    type: asTransfer ? "transfer" : alert.type,
    amount: alert.amount,
    account_id: account.id,
    to_account_id: asTransfer ? cash!.id : null,
    category_id: asTransfer ? null : guessCategory(alert.type, alert.counterparty, ctx.categories, ctx.recent),
    occurred_at: occurredAt(alert, ctx.receivedAt, ctx.tzOffsetMinutes),
    note: note.slice(0, 140),
    payment_method: alert.method,
    tags,
    recurring_rule_id: null,
  };
  return { ok: true, id: deterministicId(dedupeKey(alert, text, ctx.userId)), draft, account, matched, alert };
}
