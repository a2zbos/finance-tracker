import { z } from "zod";

/** Columns every synced row has (mirrors Postgres). */
export const baseRow = z.object({
  id: z.string().uuid(),
  user_id: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type BaseRow = z.infer<typeof baseRow>;

const paise = z.number().int();

export const accountKinds = ["bank", "cash", "upi_wallet", "credit_card", "loan"] as const;
export const account = baseRow.extend({
  name: z.string().min(1).max(40),
  kind: z.enum(accountKinds),
  opening_balance: paise,
  color: z.string(),
  icon: z.string(),
  archived: z.boolean(),
  /** Last digits of the account / card numbers, to match bank SMS and email alerts ("XX1234"). */
  last4: z.array(z.string().regex(/^\d{3,6}$/, "Use the last 3–6 digits")).max(6).default([]),
});
export type Account = z.infer<typeof account>;

export const category = baseRow.extend({
  name: z.string().min(1).max(30),
  kind: z.enum(["expense", "income"]),
  icon: z.string(),
  color: z.string(),
  sort: z.number().int(),
});
export type Category = z.infer<typeof category>;

export const paymentMethods = ["upi", "card", "cash", "netbanking", "other"] as const;
export const txnTypes = ["expense", "income", "transfer"] as const;
export const transaction = baseRow
  .extend({
    type: z.enum(txnTypes),
    amount: paise.positive(),
    account_id: z.string().uuid(),
    to_account_id: z.string().uuid().nullable(),
    category_id: z.string().uuid().nullable(),
    occurred_at: z.string(),
    note: z.string().max(140),
    payment_method: z.enum(paymentMethods),
    tags: z.array(z.string()),
    recurring_rule_id: z.string().uuid().nullable(),
  })
  .refine((t) => t.type !== "transfer" || (t.to_account_id && t.to_account_id !== t.account_id), {
    message: "Transfer needs a different destination account",
    path: ["to_account_id"],
  });
export type Transaction = z.infer<typeof transaction>;

export const budget = baseRow.extend({
  category_id: z.string().uuid(),
  amount: paise.positive(),
});
export type Budget = z.infer<typeof budget>;

export const goal = baseRow.extend({
  name: z.string().min(1).max(40),
  target: paise.positive(),
  target_date: z.string().nullable(),
  icon: z.string(),
  color: z.string(),
  archived: z.boolean(),
});
export type Goal = z.infer<typeof goal>;

export const goalContribution = baseRow.extend({
  goal_id: z.string().uuid(),
  amount: paise, // negative = withdrawal
  occurred_at: z.string(),
  note: z.string().max(140),
});
export type GoalContribution = z.infer<typeof goalContribution>;

export const cadences = ["weekly", "monthly", "yearly"] as const;
export const recurringRule = baseRow.extend({
  name: z.string().min(1).max(40),
  type: z.enum(["expense", "income"]),
  amount: paise.positive(),
  category_id: z.string().uuid().nullable(),
  account_id: z.string().uuid(),
  cadence: z.enum(cadences),
  next_due: z.string(), // yyyy-MM-dd
  // Day of month the bill is really due (1–31). Keeps "the 31st" from drifting to the 28th after
  // February. Null on rows from before this column existed: next_due's day is used instead.
  anchor_day: z.number().int().min(1).max(31).nullable().default(null),
  active: z.boolean(),
  is_subscription: z.boolean(),
  auto_log: z.boolean(),
});
export type RecurringRule = z.infer<typeof recurringRule>;

export const holdingKinds = ["mutual_fund", "stock", "fd", "crypto", "epf_ppf", "gold", "other"] as const;
export const holding = baseRow.extend({
  name: z.string().min(1).max(40),
  kind: z.enum(holdingKinds),
  invested: paise,
  current_value: paise,
  sip_amount: paise.nullable(),
  as_of: z.string(),
});
export type Holding = z.infer<typeof holding>;

export const netWorthSnapshot = baseRow.extend({
  month: z.string(), // yyyy-MM
  assets: paise,
  liabilities: paise,
});
export type NetWorthSnapshot = z.infer<typeof netWorthSnapshot>;

export const schemas = {
  accounts: account,
  categories: category,
  transactions: transaction,
  budgets: budget,
  goals: goal,
  goal_contributions: goalContribution,
  recurring_rules: recurringRule,
  holdings: holding,
  net_worth_snapshots: netWorthSnapshot,
} as const;

export type TableName = keyof typeof schemas;
export const TABLES = Object.keys(schemas) as TableName[];

export type RowOf<T extends TableName> = z.infer<(typeof schemas)[T]>;
/** What callers pass in: base columns are filled by the repo. */
export type Draft<T extends TableName> = Omit<RowOf<T>, keyof BaseRow> & { id?: string };
