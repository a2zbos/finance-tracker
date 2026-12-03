import { addMonths, format, subDays, subMonths } from "date-fns";
import { db, getMeta, setMeta } from "./dexie";
import { LOCAL_USER, removeAll, save } from "./repo";
import type {
  Account,
  BaseRow,
  Budget,
  Category,
  Goal,
  GoalContribution,
  Holding,
  RecurringRule,
  Transaction,
} from "./types";
import { TABLES } from "./types";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { deterministicId } from "@/lib/utils";
import { rupees } from "@/lib/money";
import { ymd } from "@/lib/dates";

export const DEFAULT_CATEGORIES: Array<Pick<Category, "name" | "kind" | "icon" | "color">> = [
  { name: "Food & Delivery", kind: "expense", icon: "utensils", color: "#fb923c" },
  { name: "Groceries", kind: "expense", icon: "shopping-basket", color: "#a3e635" },
  { name: "Rent", kind: "expense", icon: "home", color: "#60a5fa" },
  { name: "Transport", kind: "expense", icon: "car", color: "#facc15" },
  { name: "Going Out", kind: "expense", icon: "beer", color: "#f472b6" },
  { name: "Shopping", kind: "expense", icon: "shopping-bag", color: "#c084fc" },
  { name: "Subscriptions", kind: "expense", icon: "repeat", color: "#38bdf8" },
  { name: "Gym & Health", kind: "expense", icon: "dumbbell", color: "#34d399" },
  { name: "Gaming", kind: "expense", icon: "gamepad", color: "#818cf8" },
  { name: "Travel", kind: "expense", icon: "plane", color: "#2dd4bf" },
  { name: "Education", kind: "expense", icon: "book", color: "#fbbf24" },
  { name: "Gifts", kind: "expense", icon: "gift", color: "#fb7185" },
  { name: "EMI & Loans", kind: "expense", icon: "landmark", color: "#94a3b8" },
  { name: "Family", kind: "expense", icon: "users", color: "#f97316" },
  { name: "Misc", kind: "expense", icon: "circle-dot", color: "#64748b" },
  { name: "Salary", kind: "income", icon: "briefcase", color: "#22c55e" },
  { name: "Freelance", kind: "income", icon: "laptop", color: "#4ade80" },
  { name: "Refunds", kind: "income", icon: "undo", color: "#86efac" },
  { name: "Interest & Dividends", kind: "income", icon: "trending-up", color: "#bbf7d0" },
];

/** Tiny deterministic PRNG so demo data is stable across reloads. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function base(key: string, at: string): BaseRow {
  return { id: deterministicId(`seed:${key}`), user_id: LOCAL_USER, created_at: at, updated_at: at, deleted_at: null };
}

export function buildSeed(today = new Date()) {
  const at = subMonths(today, 3).toISOString();
  const categories: Category[] = DEFAULT_CATEGORIES.map((c, i) => ({ ...base(`cat:${c.name}`, at), ...c, sort: i }));
  const cat = (name: string) => categories.find((c) => c.name === name)!.id;

  const accounts: Account[] = [
    { ...base("acc:hdfc", at), name: "HDFC Savings", kind: "bank", opening_balance: rupees(42000), color: "#60a5fa", icon: "landmark", archived: false, last4: [] },
    { ...base("acc:cash", at), name: "Cash", kind: "cash", opening_balance: rupees(1500), color: "#a3e635", icon: "wallet", archived: false, last4: [] },
    { ...base("acc:paytm", at), name: "Paytm Wallet", kind: "upi_wallet", opening_balance: rupees(800), color: "#38bdf8", icon: "smartphone", archived: false, last4: [] },
    { ...base("acc:cc", at), name: "Credit Card", kind: "credit_card", opening_balance: 0, color: "#fb7185", icon: "credit-card", archived: false, last4: [] },
    { ...base("acc:loan", at), name: "Education Loan", kind: "loan", opening_balance: -rupees(240000), color: "#94a3b8", icon: "graduation-cap", archived: false, last4: [] },
  ];
  const bank = accounts[0].id;
  const cash = accounts[1].id;
  const cc = accounts[3].id;
  const loan = accounts[4].id;

  const r = rng(23);
  const txns: Transaction[] = [];
  const push = (key: string, t: Omit<Transaction, keyof BaseRow>) =>
    txns.push({ ...base(`txn:${key}`, t.occurred_at), ...t });

  const daily: Array<[string, number, number, number, string[]]> = [
    // [category, probability/day, min ₹, max ₹, notes]
    ["Food & Delivery", 0.55, 120, 520, ["Swiggy", "Zomato", "Chai + samosa", "Office canteen", "Biryani"]],
    ["Transport", 0.45, 40, 320, ["Uber", "Ola", "Metro card", "Rapido", "Petrol"]],
    ["Groceries", 0.15, 200, 1400, ["Blinkit", "Zepto", "BigBasket"]],
    ["Going Out", 0.1, 400, 2200, ["Movie night", "Cafe", "Bowling", "Drinks w/ boys"]],
    ["Shopping", 0.06, 500, 3500, ["Myntra", "Amazon", "Sneakers", "Decathlon"]],
    ["Gaming", 0.04, 199, 1499, ["Steam sale", "BGMI UC", "PS Store"]],
  ];

  for (let i = 90; i >= 0; i--) {
    const d = subDays(today, i);
    d.setHours(9 + Math.floor(r() * 12), Math.floor(r() * 60), 0, 0);
    for (const [name, p, min, max, notes] of daily) {
      if (r() > p) continue;
      const amount = rupees(Math.round(min + r() * (max - min)));
      push(`${i}:${name}`, {
        type: "expense",
        amount,
        account_id: name === "Shopping" ? cc : r() < 0.15 ? cash : bank,
        to_account_id: null,
        category_id: cat(name),
        occurred_at: d.toISOString(),
        note: notes[Math.floor(r() * notes.length)],
        payment_method: name === "Shopping" ? "card" : r() < 0.15 ? "cash" : "upi",
        tags: [],
        recurring_rule_id: null,
      });
    }
  }

  // Monthly fixed items for last 3 months + this month
  for (let m = 3; m >= 0; m--) {
    const month = subMonths(today, m);
    const on = (day: number) => {
      const d = new Date(month.getFullYear(), month.getMonth(), day, 10);
      return d <= today ? d.toISOString() : null;
    };
    const salaryAt = on(1);
    if (salaryAt)
      push(`salary:${m}`, { type: "income", amount: rupees(68000), account_id: bank, to_account_id: null, category_id: cat("Salary"), occurred_at: salaryAt, note: "Salary", payment_method: "netbanking", tags: [], recurring_rule_id: null });
    const rentAt = on(3);
    if (rentAt)
      push(`rent:${m}`, { type: "expense", amount: rupees(16000), account_id: bank, to_account_id: null, category_id: cat("Rent"), occurred_at: rentAt, note: "Flat rent", payment_method: "upi", tags: [], recurring_rule_id: null });
    const emiAt = on(5);
    if (emiAt)
      push(`emi:${m}`, { type: "transfer", amount: rupees(6500), account_id: bank, to_account_id: loan, category_id: null, occurred_at: emiAt, note: "Education loan EMI", payment_method: "netbanking", tags: [], recurring_rule_id: null });
    const ccAt = on(12);
    if (ccAt && m > 0)
      push(`ccbill:${m}`, { type: "transfer", amount: rupees(4200), account_id: bank, to_account_id: cc, category_id: null, occurred_at: ccAt, note: "Card bill", payment_method: "netbanking", tags: [], recurring_rule_id: null });
    const freelanceAt = on(18);
    if (freelanceAt && m % 2 === 1)
      push(`freelance:${m}`, { type: "income", amount: rupees(12000), account_id: bank, to_account_id: null, category_id: cat("Freelance"), occurred_at: freelanceAt, note: "Logo design gig", payment_method: "upi", tags: [], recurring_rule_id: null });
  }

  const nextOn = (day: number) => {
    const d = new Date(today.getFullYear(), today.getMonth(), day);
    return ymd(d < new Date(today.getFullYear(), today.getMonth(), today.getDate()) ? addMonths(d, 1) : d);
  };
  const recurring: RecurringRule[] = [
    ["Netflix", 649, 8, "Subscriptions"],
    ["Spotify", 119, 14, "Subscriptions"],
    ["Cult.fit", 1499, 20, "Gym & Health"],
    ["Jio Postpaid", 399, 25, "Subscriptions"],
    ["iCloud 200GB", 219, 27, "Subscriptions"],
  ].map(([name, amt, day, c]) => ({
    ...base(`rule:${name}`, at),
    name: name as string,
    type: "expense" as const,
    amount: rupees(amt as number),
    category_id: cat(c as string),
    account_id: bank,
    cadence: "monthly" as const,
    next_due: nextOn(day as number),
    anchor_day: day as number,
    active: true,
    is_subscription: true,
    auto_log: true,
  }));
  recurring.push({
    ...base("rule:rent", at), name: "Rent", type: "expense", amount: rupees(16000), category_id: cat("Rent"), account_id: bank,
    cadence: "monthly", next_due: nextOn(3), anchor_day: 3, active: true, is_subscription: false, auto_log: false,
  });

  const budgets: Budget[] = [
    ["Food & Delivery", 7000],
    ["Transport", 3000],
    ["Going Out", 4000],
    ["Shopping", 5000],
    ["Groceries", 3500],
    ["Gaming", 1500],
  ].map(([c, amt]) => ({ ...base(`budget:${c}`, at), category_id: cat(c as string), amount: rupees(amt as number) }));

  const goals: Goal[] = [
    { ...base("goal:bike", at), name: "Royal Enfield", target: rupees(220000), target_date: format(addMonths(today, 14), "yyyy-MM-dd"), icon: "bike", color: "#c6f432", archived: false },
    { ...base("goal:emergency", at), name: "Emergency fund", target: rupees(150000), target_date: null, icon: "shield", color: "#60a5fa", archived: false },
    { ...base("goal:goa", at), name: "Goa trip", target: rupees(25000), target_date: format(addMonths(today, 3), "yyyy-MM-dd"), icon: "palmtree", color: "#fb923c", archived: false },
  ];
  const contributions: GoalContribution[] = [];
  goals.forEach((g, gi) => {
    for (let m = 3; m >= 0; m--) {
      const d = new Date(subMonths(today, m).getFullYear(), subMonths(today, m).getMonth(), 2, 11);
      if (d > today) continue;
      contributions.push({
        ...base(`contrib:${gi}:${m}`, d.toISOString()),
        goal_id: g.id,
        amount: rupees([8000, 5000, 3000][gi] + (m === 3 ? [30000, 20000, 0][gi] : 0)),
        occurred_at: d.toISOString(),
        note: "Monthly save",
      });
    }
  });

  const asOf = today.toISOString();
  const holdings: Holding[] = [
    { ...base("h:nifty", at), name: "Nifty 50 Index Fund", kind: "mutual_fund", invested: rupees(36000), current_value: rupees(41250), sip_amount: rupees(3000), as_of: asOf },
    { ...base("h:flexi", at), name: "Parag Parikh Flexi Cap", kind: "mutual_fund", invested: rupees(24000), current_value: rupees(27890), sip_amount: rupees(2000), as_of: asOf },
    { ...base("h:stocks", at), name: "Stocks (Zerodha)", kind: "stock", invested: rupees(18000), current_value: rupees(16420), sip_amount: null, as_of: asOf },
    { ...base("h:epf", at), name: "EPF", kind: "epf_ppf", invested: rupees(52000), current_value: rupees(55800), sip_amount: null, as_of: asOf },
    { ...base("h:btc", at), name: "Bitcoin", kind: "crypto", invested: rupees(5000), current_value: rupees(6100), sip_amount: null, as_of: asOf },
  ];

  return { categories, accounts, transactions: txns, recurring_rules: recurring, budgets, goals, goal_contributions: contributions, holdings };
}

/** Seed demo data once (local mode). Not queued for sync. */
export async function ensureSeeded() {
  if (await getMeta<boolean>("seeded")) return;
  const s = buildSeed();
  const d = db();
  await d.transaction("rw", [d.categories, d.accounts, d.transactions, d.recurring_rules, d.budgets, d.goals, d.goal_contributions, d.holdings, d.meta], async () => {
    await d.categories.bulkPut(s.categories);
    await d.accounts.bulkPut(s.accounts);
    await d.transactions.bulkPut(s.transactions);
    await d.recurring_rules.bulkPut(s.recurring_rules);
    await d.budgets.bulkPut(s.budgets);
    await d.goals.bulkPut(s.goals);
    await d.goal_contributions.bulkPut(s.goal_contributions);
    await d.holdings.bulkPut(s.holdings);
    await setMeta("seeded", true);
    await setMeta("demo", true);
  });
}

/**
 * Wipe everything except categories, leaving an empty Cash + Bank account.
 * With sync on, clearing IndexedDB alone would be undone by the next pull, so rows are
 * soft-deleted instead and the deletions sync like any other edit.
 */
export async function startFresh({ synced = isSupabaseConfigured } = {}) {
  const d = db();
  if (synced) {
    await removeAll(TABLES.filter((t) => t !== "categories"));
    for (const kind of ["bank", "cash"] as const) {
      await save("accounts", {
        name: kind === "bank" ? "Bank" : "Cash",
        kind,
        opening_balance: 0,
        color: kind === "bank" ? "#60a5fa" : "#a3e635",
        icon: kind === "bank" ? "landmark" : "wallet",
        archived: false,
        last4: [],
      });
    }
    await setMeta("demo", false);
    return;
  }
  const at = new Date().toISOString();
  await d.transaction("rw", d.tables, async () => {
    await Promise.all(d.tables.map((t) => t.clear()));
    const s = buildSeed();
    await d.categories.bulkPut(s.categories.map((c) => ({ ...c, created_at: at, updated_at: at })));
    await d.accounts.bulkPut(
      s.accounts.slice(0, 2).map((a) => ({ ...a, opening_balance: 0, name: a.kind === "bank" ? "Bank" : "Cash", created_at: at, updated_at: at })),
    );
    await setMeta("seeded", true);
    await setMeta("demo", false);
  });
}
