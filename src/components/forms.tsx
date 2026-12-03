"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ZodError } from "zod";
import { ICON_NAMES, IconTile } from "./icon";
import { Button, Field, Sheet, inputCls } from "./ui";
import { remove, save } from "@/lib/db/repo";
import {
  accountKinds,
  cadences,
  holdingKinds,
  type Account,
  type Budget,
  type Goal,
  type Holding,
  type RecurringRule,
} from "@/lib/db/types";
import { useData, useOnOpen } from "@/lib/hooks";
import { formatINR, parseRupees } from "@/lib/money";
import { cn, haptic } from "@/lib/utils";
import { format } from "date-fns";

export const SWATCHES = ["#c6f432", "#22c55e", "#2dd4bf", "#60a5fa", "#818cf8", "#c084fc", "#f472b6", "#fb7185", "#fb923c", "#facc15", "#94a3b8"];

function errMsg(e: unknown) {
  if (e instanceof ZodError) return e.issues[0]?.message ?? "Invalid input";
  return e instanceof Error ? e.message : "Something went wrong";
}

/** Rupee text input that reports paise. */
export function AmountInput({
  value,
  onChange,
  label,
  allowNegative,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  allowNegative?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <Field label={label}>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-muted">₹</span>
        <input
          inputMode="decimal"
          autoFocus={autoFocus}
          className={cn(inputCls, "num pl-7")}
          value={value}
          onChange={(e) => {
            const v = e.target.value.replace(/[^\d.,-]/g, "");
            onChange(allowNegative ? v : v.replace("-", ""));
          }}
          placeholder="0"
        />
      </div>
    </Field>
  );
}

function toPaise(s: string): number | null {
  const neg = s.trim().startsWith("-");
  const p = parseRupees(s.replace("-", ""));
  return p === null ? null : neg ? -p : p;
}

function FormSheet({
  open,
  onOpenChange,
  title,
  onSubmit,
  onDelete,
  children,
  submitLabel = "Save",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  onSubmit: () => Promise<void>;
  onDelete?: () => Promise<void>;
  children: ReactNode;
  submitLabel?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useOnOpen(open, () => setError(null));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit();
      haptic(18);
      onOpenChange(false);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title}>
      <form onSubmit={submit} className="space-y-4 pb-4" noValidate>
        {children}
        {error && (
          <p role="alert" className="text-sm text-expense">
            {error}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          {onDelete && (
            <Button
              type="button"
              variant="danger"
              size="lg"
              onClick={async () => {
                await onDelete();
                onOpenChange(false);
              }}
            >
              Delete
            </Button>
          )}
          <Button type="submit" size="lg" className="flex-1" disabled={busy}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function need(p: number | null, what: string) {
  if (p === null || p === 0) throw new Error(`Enter ${what}`);
  return p;
}

function IconPicker({ icon, color, onIcon, onColor }: { icon: string; color: string; onIcon: (v: string) => void; onColor: (v: string) => void }) {
  return (
    <div className="space-y-3">
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {ICON_NAMES.map((n) => (
          <button
            type="button"
            key={n}
            aria-label={`Icon ${n}`}
            aria-pressed={icon === n}
            onClick={() => onIcon(n)}
            className={cn("shrink-0 cursor-pointer rounded-2xl p-1 ring-2", icon === n ? "ring-accent" : "ring-transparent")}
          >
            <IconTile name={n} color={color} />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {SWATCHES.map((c) => (
          <button
            type="button"
            key={c}
            aria-label={`Color ${c}`}
            aria-pressed={color === c}
            onClick={() => onColor(c)}
            className={cn("size-8 cursor-pointer rounded-full ring-2 ring-offset-2 ring-offset-bg", color === c ? "ring-fg" : "ring-transparent")}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  );
}

/* ---------------- Budget ---------------- */
export function BudgetSheet({ open, onOpenChange, budget }: { open: boolean; onOpenChange: (o: boolean) => void; budget: Budget | null }) {
  const data = useData();
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  useOnOpen(open, () => {
    setCategoryId(budget?.category_id ?? "");
    setAmount(budget ? String(budget.amount / 100) : "");
  });
  const taken = new Set(data?.budgets.filter((b) => b.id !== budget?.id).map((b) => b.category_id));
  const options = data?.categories.filter((c) => c.kind === "expense" && !taken.has(c.id)) ?? [];
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={budget ? "Edit budget" : "New monthly budget"}
      onSubmit={async () => {
        if (!categoryId) throw new Error("Pick a category");
        await save("budgets", { id: budget?.id, category_id: categoryId, amount: need(toPaise(amount), "a monthly limit") });
        toast.success("Budget saved");
      }}
      onDelete={budget ? () => remove("budgets", budget.id) : undefined}
    >
      <Field label="Category">
        <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Choose…</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <AmountInput label="Monthly limit" value={amount} onChange={setAmount} />
    </FormSheet>
  );
}

/* ---------------- Goal ---------------- */
export function GoalSheet({ open, onOpenChange, goal }: { open: boolean; onOpenChange: (o: boolean) => void; goal: Goal | null }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [date, setDate] = useState("");
  const [icon, setIcon] = useState("target");
  const [color, setColor] = useState(SWATCHES[0]);
  useOnOpen(open, () => {
    setName(goal?.name ?? "");
    setTarget(goal ? String(goal.target / 100) : "");
    setDate(goal?.target_date ?? "");
    setIcon(goal?.icon ?? "target");
    setColor(goal?.color ?? SWATCHES[0]);
  });
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={goal ? "Edit goal" : "New goal"}
      onSubmit={async () => {
        await save("goals", {
          id: goal?.id,
          name: name.trim(),
          target: need(toPaise(target), "a target amount"),
          target_date: date || null,
          icon,
          color,
          archived: false,
        });
        toast.success("Goal saved");
      }}
      onDelete={goal ? () => remove("goals", goal.id) : undefined}
    >
      <Field label="What are you saving for?">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="New laptop, Goa trip…" maxLength={40} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <AmountInput label="Target" value={target} onChange={setTarget} />
        <Field label="By (optional)">
          <input type="date" className={inputCls} value={date} min={format(new Date(), "yyyy-MM-dd")} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <IconPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
    </FormSheet>
  );
}

export function ContributeSheet({ open, onOpenChange, goal }: { open: boolean; onOpenChange: (o: boolean) => void; goal: Goal | null }) {
  const [amount, setAmount] = useState("");
  const [withdraw, setWithdraw] = useState(false);
  useOnOpen(open, () => {
    setAmount("");
    setWithdraw(false);
  });
  if (!goal) return null;
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`${withdraw ? "Withdraw from" : "Add to"} ${goal.name}`}
      submitLabel={withdraw ? "Withdraw" : "Add money"}
      onSubmit={async () => {
        const p = need(toPaise(amount), "an amount");
        await save("goal_contributions", {
          goal_id: goal.id,
          amount: withdraw ? -Math.abs(p) : Math.abs(p),
          occurred_at: new Date().toISOString(),
          note: "",
        });
        toast.success(`${withdraw ? "Withdrew" : "Added"} ${formatINR(Math.abs(p))}`);
      }}
    >
      <AmountInput label="Amount" value={amount} onChange={setAmount} autoFocus />
      <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-muted">
        <input type="checkbox" checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        This is a withdrawal
      </label>
    </FormSheet>
  );
}

/* ---------------- Recurring / bills ---------------- */
export function RuleSheet({ open, onOpenChange, rule }: { open: boolean; onOpenChange: (o: boolean) => void; rule: RecurringRule | null }) {
  const data = useData();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<RecurringRule["cadence"]>("monthly");
  const [nextDue, setNextDue] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [isSub, setIsSub] = useState(true);
  const [autoLog, setAutoLog] = useState(true);
  useOnOpen(open, () => {
    setName(rule?.name ?? "");
    setAmount(rule ? String(rule.amount / 100) : "");
    setCadence(rule?.cadence ?? "monthly");
    setNextDue(rule?.next_due ?? format(new Date(), "yyyy-MM-dd"));
    setCategoryId(rule?.category_id ?? data?.categories.find((c) => c.name === "Subscriptions")?.id ?? "");
    setAccountId(rule?.account_id ?? data?.accounts[0]?.id ?? "");
    setIsSub(rule?.is_subscription ?? true);
    setAutoLog(rule?.auto_log ?? true);
  });
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={rule ? "Edit bill" : "New bill or subscription"}
      onSubmit={async () => {
        await save("recurring_rules", {
          id: rule?.id,
          name: name.trim(),
          type: "expense",
          amount: need(toPaise(amount), "an amount"),
          category_id: categoryId || null,
          account_id: accountId,
          cadence,
          next_due: nextDue,
          // Picking a date sets the bill's day of month; leaving it alone keeps the original anchor.
          anchor_day: rule && nextDue === rule.next_due ? rule.anchor_day : Number(nextDue.slice(8, 10)),
          active: rule?.active ?? true,
          is_subscription: isSub,
          auto_log: autoLog,
        });
        toast.success("Saved");
      }}
      onDelete={rule ? () => remove("recurring_rules", rule.id) : undefined}
    >
      <Field label="Name">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Netflix, rent, gym…" maxLength={40} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <AmountInput label="Amount" value={amount} onChange={setAmount} />
        <Field label="Repeats">
          <select className={inputCls} value={cadence} onChange={(e) => setCadence(e.target.value as RecurringRule["cadence"])}>
            {cadences.map((c) => (
              <option key={c} value={c}>
                {c[0].toUpperCase() + c.slice(1)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Next due">
          <input type="date" className={inputCls} value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
        </Field>
        <Field label="Paid from">
          <select className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Category">
        <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">None</option>
          {data?.categories
            .filter((c) => c.kind === "expense")
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      </Field>
      <div className="space-y-2 text-sm text-fg-muted">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={isSub} onChange={(e) => setIsSub(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          It&apos;s a subscription (show in subscriptions total)
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={autoLog} onChange={(e) => setAutoLog(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Log it automatically on the due date
        </label>
      </div>
    </FormSheet>
  );
}

/* ---------------- Account ---------------- */
const KIND_LABEL: Record<Account["kind"], string> = {
  bank: "Bank account",
  cash: "Cash",
  upi_wallet: "UPI / wallet",
  credit_card: "Credit card",
  loan: "Loan",
};
const KIND_ICON: Record<Account["kind"], string> = {
  bank: "landmark",
  cash: "wallet",
  upi_wallet: "smartphone",
  credit_card: "credit-card",
  loan: "graduation-cap",
};

export function AccountSheet({ open, onOpenChange, account }: { open: boolean; onOpenChange: (o: boolean) => void; account: Account | null }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Account["kind"]>("bank");
  const [opening, setOpening] = useState("");
  const [color, setColor] = useState(SWATCHES[3]);
  const [digits, setDigits] = useState("");
  useOnOpen(open, () => {
    setDigits(account?.last4.join(", ") ?? "");
    setName(account?.name ?? "");
    setKind(account?.kind ?? "bank");
    setOpening(account ? String(Math.abs(account.opening_balance) / 100) : "");
    setColor(account?.color ?? SWATCHES[3]);
  });
  const owes = kind === "loan" || kind === "credit_card";
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={account ? "Edit account" : "New account"}
      onSubmit={async () => {
        const p = toPaise(opening || "0") ?? 0;
        await save("accounts", {
          id: account?.id,
          name: name.trim(),
          kind,
          opening_balance: owes ? -Math.abs(p) : p,
          color,
          icon: KIND_ICON[kind],
          archived: false,
          last4: [...new Set(digits.split(/[\s,]+/).filter(Boolean))],
        });
        toast.success("Account saved");
      }}
      onDelete={account ? () => save("accounts", { ...account, archived: true }).then(() => {}) : undefined}
    >
      <Field label="Name">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="SBI Savings" maxLength={40} />
      </Field>
      <Field label="Type">
        <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as Account["kind"])}>
          {accountKinds.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <AmountInput label={owes ? "Amount owed at start" : "Starting balance"} value={opening} onChange={setOpening} />
      <Field label="Last digits of account / card numbers" hint="Bank SMS and emails mention these (XX1234). Separate several with commas.">
        <input
          className={cn(inputCls, "num")}
          inputMode="numeric"
          value={digits}
          onChange={(e) => setDigits(e.target.value.replace(/[^\d,\s]/g, ""))}
          placeholder="1234"
          aria-label="Last digits of account or card numbers"
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        {SWATCHES.map((c) => (
          <button
            type="button"
            key={c}
            aria-label={`Color ${c}`}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
            className={cn("size-8 cursor-pointer rounded-full ring-2 ring-offset-2 ring-offset-bg", color === c ? "ring-fg" : "ring-transparent")}
            style={{ background: c }}
          />
        ))}
      </div>
    </FormSheet>
  );
}

export { KIND_LABEL };

/* ---------------- Holding ---------------- */
export const HOLDING_LABEL: Record<Holding["kind"], string> = {
  mutual_fund: "Mutual fund",
  stock: "Stocks",
  fd: "Fixed deposit",
  crypto: "Crypto",
  epf_ppf: "EPF / PPF",
  gold: "Gold",
  other: "Other",
};

export function HoldingSheet({ open, onOpenChange, holding }: { open: boolean; onOpenChange: (o: boolean) => void; holding: Holding | null }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Holding["kind"]>("mutual_fund");
  const [invested, setInvested] = useState("");
  const [value, setValue] = useState("");
  const [sip, setSip] = useState("");
  useOnOpen(open, () => {
    setName(holding?.name ?? "");
    setKind(holding?.kind ?? "mutual_fund");
    setInvested(holding ? String(holding.invested / 100) : "");
    setValue(holding ? String(holding.current_value / 100) : "");
    setSip(holding?.sip_amount ? String(holding.sip_amount / 100) : "");
  });
  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={holding ? "Update investment" : "New investment"}
      onSubmit={async () => {
        const inv = toPaise(invested || "0") ?? 0;
        await save("holdings", {
          id: holding?.id,
          name: name.trim(),
          kind,
          invested: inv,
          current_value: toPaise(value || "") ?? inv,
          sip_amount: sip ? toPaise(sip) : null,
          as_of: new Date().toISOString(),
        });
        toast.success("Investment saved");
      }}
      onDelete={holding ? () => remove("holdings", holding.id) : undefined}
    >
      <Field label="Name">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nifty 50 Index Fund" maxLength={40} />
      </Field>
      <Field label="Type">
        <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as Holding["kind"])}>
          {holdingKinds.map((k) => (
            <option key={k} value={k}>
              {HOLDING_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <AmountInput label="Invested" value={invested} onChange={setInvested} />
        <AmountInput label="Current value" value={value} onChange={setValue} />
      </div>
      <AmountInput label="Monthly SIP (optional)" value={sip} onChange={setSip} />
    </FormSheet>
  );
}
