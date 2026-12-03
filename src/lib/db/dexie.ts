import Dexie, { type Table } from "dexie";
import type {
  Account,
  Budget,
  Category,
  Goal,
  GoalContribution,
  Holding,
  NetWorthSnapshot,
  RecurringRule,
  TableName,
  Transaction,
} from "./types";

export interface OutboxEntry {
  seq?: number;
  table: TableName;
  row_id: string;
  queued_at: string;
}

export interface Meta {
  key: string;
  value: unknown;
}

export class PaisaDB extends Dexie {
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  goals!: Table<Goal, string>;
  goal_contributions!: Table<GoalContribution, string>;
  recurring_rules!: Table<RecurringRule, string>;
  holdings!: Table<Holding, string>;
  net_worth_snapshots!: Table<NetWorthSnapshot, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<Meta, string>;

  constructor(name = "paisa") {
    super(name);
    this.version(1).stores({
      accounts: "id, updated_at",
      categories: "id, kind, updated_at",
      transactions: "id, occurred_at, account_id, to_account_id, category_id, recurring_rule_id, updated_at",
      budgets: "id, category_id, updated_at",
      goals: "id, updated_at",
      goal_contributions: "id, goal_id, occurred_at, updated_at",
      recurring_rules: "id, next_due, updated_at",
      holdings: "id, updated_at",
      net_worth_snapshots: "id, &month, updated_at",
      outbox: "++seq, [table+row_id]",
      meta: "key",
    });
  }
}

let _db: PaisaDB | null = null;
export function db(): PaisaDB {
  if (!_db) _db = new PaisaDB();
  return _db;
}

/** For tests: swap in a fresh DB instance. */
export function setDb(instance: PaisaDB) {
  _db = instance;
}

/** Delete the whole local database (all tables, outbox and sync cursors). Next db() call starts empty. */
export async function resetLocalData() {
  await db().delete();
  _db = null;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db().meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown) {
  await db().meta.put({ key, value });
}
