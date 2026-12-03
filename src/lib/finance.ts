import { format, parseISO, subDays, subMonths } from "date-fns";
import { daysLeftInMonth, inMonth, nextOccurrence, ym, ymd, ymdToIso } from "./dates";
import type {
  Account,
  Budget,
  Category,
  Goal,
  GoalContribution,
  Holding,
  RecurringRule,
  Transaction,
} from "./db/types";
import type { Paise } from "./money";
import { deterministicId } from "./utils";

/** Signed effect of a transaction on one account. */
export function effectOn(accountId: string, t: Transaction): Paise {
  if (t.type === "income") return t.account_id === accountId ? t.amount : 0;
  if (t.type === "expense") return t.account_id === accountId ? -t.amount : 0;
  // transfer
  if (t.account_id === accountId) return -t.amount;
  if (t.to_account_id === accountId) return t.amount;
  return 0;
}

export function accountBalance(a: Account, txns: Transaction[]): Paise {
  return txns.reduce((bal, t) => bal + effectOn(a.id, t), a.opening_balance);
}

/**
 * One account's picture: balance, money in/out this month (transfers included, since they
 * move this account's money), and its balance at the end of each of the last `months` months.
 */
export function accountSummary(a: Account, txns: Transaction[], months = 6, today = new Date()) {
  const mine = txns.filter((t) => t.account_id === a.id || t.to_account_id === a.id);
  let monthIn = 0;
  let monthOut = 0;
  for (const t of mine) {
    if (!inMonth(t.occurred_at, today)) continue;
    const e = effectOn(a.id, t);
    if (e > 0) monthIn += e;
    else monthOut -= e;
  }
  const series = Array.from({ length: months }, (_, i) => {
    const m = subMonths(today, months - 1 - i);
    const end = i === months - 1 ? today : new Date(m.getFullYear(), m.getMonth() + 1, 0, 23, 59, 59, 999);
    const endIso = end.toISOString();
    return { label: format(m, "MMM"), value: accountBalance(a, mine.filter((t) => t.occurred_at <= endIso)) };
  });
  return { balance: accountBalance(a, mine), monthIn, monthOut, series, txns: mine };
}

export function balances(accounts: Account[], txns: Transaction[]) {
  return new Map(accounts.map((a) => [a.id, accountBalance(a, txns)]));
}

export function netWorth(accounts: Account[], txns: Transaction[], holdings: Holding[]) {
  let assets = 0;
  let liabilities = 0;
  for (const a of accounts) {
    const b = accountBalance(a, txns);
    if (b >= 0) assets += b;
    else liabilities += -b;
  }
  for (const h of holdings) assets += h.current_value;
  return { assets, liabilities, net: assets - liabilities };
}

export function monthTotals(txns: Transaction[], d = new Date()) {
  let income = 0;
  let expense = 0;
  for (const t of txns) {
    if (!inMonth(t.occurred_at, d)) continue;
    if (t.type === "income") income += t.amount;
    else if (t.type === "expense") expense += t.amount;
  }
  return { income, expense, saved: income - expense };
}

export function spendByCategory(txns: Transaction[], d = new Date()) {
  const m = new Map<string, Paise>();
  for (const t of txns) {
    if (t.type !== "expense" || !t.category_id || !inMonth(t.occurred_at, d)) continue;
    m.set(t.category_id, (m.get(t.category_id) ?? 0) + t.amount);
  }
  return m;
}

export type BudgetStatus = {
  budget: Budget;
  category: Category | undefined;
  spent: Paise;
  left: Paise;
  pct: number;
  level: "ok" | "warn" | "over";
};

export function budgetStatuses(budgets: Budget[], categories: Category[], txns: Transaction[], d = new Date()) {
  const spend = spendByCategory(txns, d);
  const cats = new Map(categories.map((c) => [c.id, c]));
  return budgets
    .map<BudgetStatus>((b) => {
      const spent = spend.get(b.category_id) ?? 0;
      const pct = spent / b.amount;
      return {
        budget: b,
        category: cats.get(b.category_id),
        spent,
        left: b.amount - spent,
        pct,
        level: pct >= 1 ? "over" : pct >= 0.8 ? "warn" : "ok",
      };
    })
    .sort((a, b) => b.pct - a.pct);
}

/** Bills still to be paid this month from active expense rules. */
export function upcomingThisMonth(rules: RecurringRule[], today = new Date()) {
  const end = format(new Date(today.getFullYear(), today.getMonth() + 1, 0), "yyyy-MM-dd");
  const t = ymd(today);
  let total = 0;
  for (const r of rules) {
    if (!r.active || r.type !== "expense") continue;
    let due = r.next_due;
    while (due <= end) {
      if (due >= t) total += r.amount;
      due = nextOccurrence(due, r.cadence, r.anchor_day);
    }
  }
  return total;
}

/**
 * How much can be spent per day for the rest of the month.
 * With budgets: total budget − spent − remaining bills. Without: income − spent − bills.
 */
export function safeToSpendToday(
  budgets: Budget[],
  txns: Transaction[],
  rules: RecurringRule[],
  today = new Date(),
): Paise {
  const { income, expense } = monthTotals(txns, today);
  const pool = budgets.length ? budgets.reduce((a, b) => a + b.amount, 0) : income;
  const remaining = pool - expense - upcomingThisMonth(rules, today);
  return Math.max(0, Math.floor(remaining / daysLeftInMonth(today)));
}

/** Transactions that are due for a rule up to `today`, with deterministic ids (idempotent). */
export function dueOccurrences(rule: RecurringRule, today = new Date()) {
  const out: { id: string; date: string }[] = [];
  if (!rule.active || !rule.auto_log) return { occurrences: out, nextDue: rule.next_due };
  const t = ymd(today);
  let due = rule.next_due;
  let guard = 0;
  while (due <= t && guard++ < 400) {
    out.push({ id: deterministicId(`${rule.id}:${due}`), date: due });
    due = nextOccurrence(due, rule.cadence, rule.anchor_day);
  }
  return { occurrences: out, nextDue: due };
}

export function materialize(rule: RecurringRule, today = new Date()) {
  const { occurrences, nextDue } = dueOccurrences(rule, today);
  const txns = occurrences.map((o) => ({
    id: o.id,
    type: rule.type,
    amount: rule.amount,
    account_id: rule.account_id,
    to_account_id: null,
    category_id: rule.category_id,
    occurred_at: ymdToIso(o.date),
    note: rule.name,
    payment_method: "upi" as const,
    tags: rule.is_subscription ? ["subscription"] : [],
    recurring_rule_id: rule.id,
  }));
  return { txns, nextDue };
}

export function monthlyCost(rule: RecurringRule): Paise {
  if (rule.cadence === "weekly") return Math.round((rule.amount * 52) / 12);
  if (rule.cadence === "yearly") return Math.round(rule.amount / 12);
  return rule.amount;
}

export function goalProgress(goal: Goal, contributions: GoalContribution[], today = new Date()) {
  const mine = contributions.filter((c) => c.goal_id === goal.id);
  const saved = mine.reduce((a, c) => a + c.amount, 0);
  const since = subMonths(today, 3).toISOString();
  const recent = mine.filter((c) => c.occurred_at >= since).reduce((a, c) => a + c.amount, 0);
  const perMonth = recent / 3;
  const left = Math.max(0, goal.target - saved);
  const monthsToGo = left === 0 ? 0 : perMonth > 0 ? Math.ceil(left / perMonth) : null;
  let neededPerMonth: Paise | null = null;
  if (goal.target_date && left > 0) {
    const target = parseISO(goal.target_date);
    const months = Math.max(
      1,
      (target.getFullYear() - today.getFullYear()) * 12 + target.getMonth() - today.getMonth(),
    );
    neededPerMonth = Math.ceil(left / months);
  }
  return { saved, left, pct: Math.min(1, saved / goal.target), perMonth, monthsToGo, neededPerMonth };
}

/** Consecutive days (ending today or yesterday) with at least one logged transaction. */
export function loggingStreak(txns: Transaction[], today = new Date()) {
  const days = new Set(txns.map((t) => ymd(parseISO(t.occurred_at))));
  let d = today;
  if (!days.has(ymd(d))) d = subDays(d, 1);
  let n = 0;
  while (days.has(ymd(d))) {
    n++;
    d = subDays(d, 1);
  }
  return n;
}

/** Daily expense totals for the last `n` days (oldest first). */
export function dailySpend(txns: Transaction[], n = 30, today = new Date()) {
  const map = new Map<string, Paise>();
  for (const t of txns) {
    if (t.type !== "expense") continue;
    const k = ymd(parseISO(t.occurred_at));
    map.set(k, (map.get(k) ?? 0) + t.amount);
  }
  return Array.from({ length: n }, (_, i) => {
    const d = subDays(today, n - 1 - i);
    return { date: ymd(d), label: format(d, "d MMM"), value: map.get(ymd(d)) ?? 0 };
  });
}

/**
 * Net worth at the end of each of the last `months` months. Account balances are exact
 * (replayed from transactions); holdings use saved snapshots when present, else current value.
 */
export function netWorthSeries(
  accounts: Account[],
  txns: Transaction[],
  holdings: Holding[],
  snapshots: { month: string; assets: number; liabilities: number }[] = [],
  months = 6,
  today = new Date(),
) {
  const holdingsNow = holdings.reduce((a, h) => a + h.current_value, 0);
  const snap = new Map(snapshots.map((s) => [s.month, s.assets - s.liabilities]));
  return Array.from({ length: months }, (_, i) => {
    const m = subMonths(today, months - 1 - i);
    const key = ym(m);
    const end = i === months - 1 ? today : new Date(m.getFullYear(), m.getMonth() + 1, 0, 23, 59, 59);
    const endIso = end.toISOString();
    if (snap.has(key) && i !== months - 1) return { label: format(m, "MMM"), value: snap.get(key)! };
    const upTo = txns.filter((t) => t.occurred_at <= endIso);
    const nw = netWorth(accounts, upTo, []).net + holdingsNow;
    return { label: format(m, "MMM"), value: nw };
  });
}

export function currentMonthKey(today = new Date()) {
  return ym(today);
}
