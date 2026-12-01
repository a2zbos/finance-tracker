"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, useSyncExternalStore } from "react";
import { db } from "./db/dexie";
import { alive } from "./db/repo";
import type {
  Account,
  Budget,
  Category,
  Goal,
  GoalContribution,
  Holding,
  NetWorthSnapshot,
  RecurringRule,
  Transaction,
} from "./db/types";
import { syncEngine, type SyncState } from "./sync/engine";

export type AppData = {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[]; // newest first
  budgets: Budget[];
  goals: Goal[];
  contributions: GoalContribution[];
  rules: RecurringRule[];
  holdings: Holding[];
  snapshots: NetWorthSnapshot[];
  catById: Map<string, Category>;
  accById: Map<string, Account>;
};

/**
 * One live snapshot of everything (single user → a few thousand rows at most).
 * Dexie live queries re-run on any write, including writes from other tabs and from sync.
 */
export function useData(): AppData | undefined {
  return useLiveQuery(async () => {
    const d = db();
    const [accounts, categories, transactions, budgets, goals, contributions, rules, holdings, snapshots] =
      await Promise.all([
        d.accounts.toArray(),
        d.categories.toArray(),
        d.transactions.orderBy("occurred_at").reverse().toArray(),
        d.budgets.toArray(),
        d.goals.toArray(),
        d.goal_contributions.toArray(),
        d.recurring_rules.orderBy("next_due").toArray(),
        d.holdings.toArray(),
        d.net_worth_snapshots.toArray(),
      ]);
    const a = alive(accounts).filter((x) => !x.archived);
    const c = alive(categories).sort((x, y) => x.sort - y.sort);
    return {
      accounts: a,
      categories: c,
      transactions: alive(transactions),
      budgets: alive(budgets),
      goals: alive(goals).filter((g) => !g.archived),
      contributions: alive(contributions),
      rules: alive(rules),
      holdings: alive(holdings),
      snapshots: alive(snapshots).sort((x, y) => x.month.localeCompare(y.month)),
      catById: new Map(c.map((x) => [x.id, x])),
      accById: new Map(a.map((x) => [x.id, x])),
    };
  });
}

export function useSyncState() {
  const [s, setS] = useState<SyncState>({ status: "local" });
  useEffect(() => syncEngine.subscribe(setS), []);
  return s;
}

export function useMediaQuery(q: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(q);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}

const noop = () => () => {};
/** False during prerender/hydration, true on the client. No effect, no extra render pass. */
export function useIsClient() {
  return useSyncExternalStore(noop, () => true, () => false);
}

/** Current theme from <html data-theme>, kept live. */
export function useTheme(): "dark" | "light" {
  return useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => mo.disconnect();
    },
    () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
    () => "dark",
  );
}

export function setTheme(t: "dark" | "light") {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem("theme", t);
  } catch {
    /* private mode */
  }
}

/** Run `reset` (which may set state) at the moment `open` flips to true. Render-phase, no effect. */
export function useOnOpen(open: boolean, reset: () => void) {
  const [prev, setPrev] = useState(false);
  if (open !== prev) {
    setPrev(open);
    if (open) reset();
  }
}
