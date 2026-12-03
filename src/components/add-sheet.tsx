"use client";

import { ClipboardPaste, Delete } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { format, parseISO, subDays } from "date-fns";
import { IconTile } from "./icon";
import { Button, Segmented, Sheet, inputCls } from "./ui";
import { getCurrentUser, remove, restore, save } from "@/lib/db/repo";
import { buildFromAlert } from "@/lib/ingest/build";
import { reviewedTags } from "@/lib/review";
import { paymentMethods, type Transaction } from "@/lib/db/types";
import { useData, useOnOpen } from "@/lib/hooks";
import { formatINR, formatPlain } from "@/lib/money";
import { ui, useUI } from "@/lib/ui-store";
import { cn, haptic } from "@/lib/utils";
import { getMeta, setMeta } from "@/lib/db/dexie";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"] as const;
const PM_LABEL: Record<(typeof paymentMethods)[number], string> = {
  upi: "UPI",
  card: "Card",
  cash: "Cash",
  netbanking: "Net banking",
  other: "Other",
};

/** "125000.5" → "1,25,000.5" (keeps what the user typed after the dot) */
function displayAmount(raw: string) {
  if (!raw) return "0";
  const [i, f] = raw.split(".");
  const int = formatPlain(Number(i || 0) * 100);
  return f === undefined ? int : `${int}.${f}`;
}

function toPaise(s: string) {
  if (!s) return 0;
  const [i, f = ""] = s.split(".");
  return Number(i || 0) * 100 + Number(f.padEnd(2, "0").slice(0, 2));
}

export function AddSheet() {
  const open = useUI((s) => s.addOpen);
  const editing = useUI((s) => s.editing);
  const initialType = useUI((s) => s.addType);
  const presetAccount = useUI((s) => s.addAccountId);
  const data = useData();

  const [type, setType] = useState<Transaction["type"]>("expense");
  const [raw, setRaw] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(""); // set when the sheet opens (keeps prerender pure)
  const [method, setMethod] = useState<Transaction["payment_method"]>("upi");
  const [error, setError] = useState<string | null>(null);
  // Filled from a pasted bank SMS: keeps its dedupe id, tags and exact time.
  const [pasted, setPasted] = useState<{ id: string; tags: string[]; occurred_at: string } | null>(null);

  // Reset whenever the sheet opens (render-phase, no cascading effect)
  useOnOpen(open, () => {
    setError(null);
    setPasted(null);
    if (editing) {
      setType(editing.type);
      setRaw(String(editing.amount / 100));
      setCategoryId(editing.category_id);
      setAccountId(editing.account_id);
      setToAccountId(editing.to_account_id);
      setNote(editing.note);
      setDate(format(new Date(editing.occurred_at), "yyyy-MM-dd"));
      setMethod(editing.payment_method);
    } else {
      setType(initialType);
      setRaw("");
      setCategoryId(null);
      setNote("");
      setToAccountId(null);
      setDate(format(new Date(), "yyyy-MM-dd"));
    }
  });
  // Remember last-used account & payment method for new entries
  useEffect(() => {
    if (!open || editing) return;
    let live = true;
    Promise.all([getMeta<string>("last_account"), getMeta<Transaction["payment_method"]>("last_method")]).then(([id, m]) => {
      if (!live) return;
      setAccountId(presetAccount ?? id ?? null);
      setMethod(m ?? "upi");
    });
    return () => {
      live = false;
    };
  }, [open, editing, presetAccount]);

  const accounts = data?.accounts ?? [];
  const account = accountId && data?.accById.get(accountId) ? accountId : accounts[0]?.id ?? null;

  // Categories of the right kind, most-used first (last 60 days)
  const categories = useMemo(() => {
    if (!data || type === "transfer") return [];
    const since = subDays(new Date(), 60).toISOString();
    const use = new Map<string, number>();
    for (const t of data.transactions) {
      if (t.occurred_at < since) break;
      if (t.category_id) use.set(t.category_id, (use.get(t.category_id) ?? 0) + 1);
    }
    return data.categories
      .filter((c) => c.kind === type)
      .sort((a, b) => (use.get(b.id) ?? 0) - (use.get(a.id) ?? 0) || a.sort - b.sort);
  }, [data, type]);

  const press = (k: (typeof KEYS)[number]) => {
    haptic(6);
    setError(null);
    setRaw((r) => {
      if (k === "del") return r.slice(0, -1);
      if (k === ".") return r.includes(".") ? r : (r || "0") + ".";
      if (r.includes(".") && r.split(".")[1].length >= 2) return r;
      if (r.replace(".", "").length >= 9) return r;
      if (r === "0") return k;
      return r + k;
    });
  };

  // Physical keyboard support (desktop)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      if (/^[0-9]$/.test(e.key)) press(e.key as (typeof KEYS)[number]);
      else if (e.key === ".") press(".");
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Enter") document.getElementById("add-save")?.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const amount = toPaise(raw);

  async function pasteAlert() {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      return setError("Allow clipboard access, or share the SMS to Paisa instead");
    }
    if (!data) return;
    const r = buildFromAlert(text, {
      userId: getCurrentUser(),
      accounts: data.accounts,
      categories: data.categories,
      recent: data.transactions,
      receivedAt: new Date(),
      source: "paste",
    });
    if (!r.ok) return setError(`Couldn't read that message: ${r.reason}`);
    const d = r.draft;
    haptic(12);
    setError(null);
    setType(d.type);
    setRaw(String(d.amount / 100));
    setCategoryId(d.category_id);
    setAccountId(d.account_id);
    setToAccountId(d.to_account_id);
    setNote(d.note);
    setMethod(d.payment_method);
    setDate(format(parseISO(d.occurred_at), "yyyy-MM-dd"));
    setPasted({ id: r.id, tags: d.tags, occurred_at: d.occurred_at });
    if (!r.matched) toast("No account matched the digits in that SMS. Check “Paid from”.");
  }

  async function onSave() {
    if (!amount) return setError("Enter an amount");
    if (!account) return setError("Add an account first");
    if (type !== "transfer" && !categoryId) return setError("Pick a category");
    if (type === "transfer" && (!toAccountId || toAccountId === account)) return setError("Pick where the money goes");
    const occurred = new Date(`${date}T${format(new Date(), "HH:mm:ss")}`);
    try {
      const saved = await save("transactions", {
        id: editing?.id ?? pasted?.id,
        type,
        amount,
        account_id: account,
        to_account_id: type === "transfer" ? toAccountId : null,
        category_id: type === "transfer" ? null : categoryId,
        occurred_at:
          editing && date === format(new Date(editing.occurred_at), "yyyy-MM-dd")
            ? editing.occurred_at
            : pasted && date === format(new Date(pasted.occurred_at), "yyyy-MM-dd")
              ? pasted.occurred_at
              : occurred.toISOString(),
        note: note.trim(),
        payment_method: method,
        // You've looked at it, so it leaves the review queue.
        tags: reviewedTags(editing?.tags ?? pasted?.tags ?? []),
        recurring_rule_id: editing?.recurring_rule_id ?? null,
      });
      await setMeta("last_account", account);
      await setMeta("last_method", method);
      haptic(18);
      ui.closeAdd();
      const cat = saved.category_id ? data?.catById.get(saved.category_id)?.name : "Transfer";
      toast.success(`${editing ? "Updated" : "Logged"} ${formatINR(saved.amount)} · ${cat}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
  }

  async function onDelete() {
    if (!editing) return;
    await remove("transactions", editing.id);
    ui.closeAdd();
    toast("Transaction deleted", { action: { label: "Undo", onClick: () => restore("transactions", editing.id) } });
  }

  const today = format(new Date(), "yyyy-MM-dd");
  const yesterday = format(subDays(new Date(), 1), "yyyy-MM-dd");

  return (
    <Sheet open={open} onOpenChange={(o) => (o ? null : ui.closeAdd())} title={editing ? "Edit transaction" : "Add transaction"}>
      <div className="space-y-4">
        {!editing && (
          <button
            type="button"
            onClick={pasteAlert}
            className="-mt-2 inline-flex cursor-pointer items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
          >
            <ClipboardPaste className="size-4" aria-hidden /> Paste bank SMS
          </button>
        )}
        <Segmented
          id="add-type"
          value={type}
          onChange={(v) => {
            setType(v);
            setCategoryId(null);
          }}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
            { value: "transfer", label: "Transfer" },
          ]}
        />

        {/* Amount display */}
        <div className="flex min-h-16 items-baseline justify-center gap-1" aria-live="polite">
          <span className="text-2xl text-fg-muted">₹</span>
          <span
            className={cn(
              "num text-5xl font-semibold",
              !raw && "text-fg-subtle",
              type === "income" && raw && "text-income",
            )}
          >
            {displayAmount(raw)}
          </span>
        </div>

        {/* Category chips */}
        {type !== "transfer" && (
          <div>
            <p className="mb-2 text-xs font-medium text-fg-muted">Category</p>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    haptic(6);
                    setCategoryId(c.id);
                    setError(null);
                  }}
                  aria-pressed={categoryId === c.id}
                  className={cn(
                    "flex shrink-0 cursor-pointer flex-col items-center gap-1.5 rounded-2xl border px-2 py-2 transition-colors",
                    "w-[76px]",
                    categoryId === c.id ? "border-accent bg-accent/10" : "border-border hover:bg-card-hover",
                  )}
                >
                  <IconTile name={c.icon} color={c.color} size="sm" />
                  <span className="line-clamp-1 text-[11px] leading-tight">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Accounts */}
        <div className="grid gap-3 sm:grid-cols-2">
          <ChipRow
            label={type === "transfer" ? "From" : type === "income" ? "Into" : "Paid from"}
            items={accounts.map((a) => ({ id: a.id, label: a.name }))}
            value={account}
            onChange={setAccountId}
          />
          {type === "transfer" ? (
            <ChipRow
              label="To"
              items={accounts.filter((a) => a.id !== account).map((a) => ({ id: a.id, label: a.name }))}
              value={toAccountId}
              onChange={setToAccountId}
            />
          ) : (
            <ChipRow
              label="Via"
              items={paymentMethods.map((m) => ({ id: m, label: PM_LABEL[m] }))}
              value={method}
              onChange={(v) => setMethod(v as Transaction["payment_method"])}
            />
          )}
        </div>

        <div className="flex gap-2">
          <input
            className={cn(inputCls, "flex-1")}
            placeholder="Note (optional)"
            value={note}
            maxLength={140}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Note"
          />
          <select
            aria-label="Date"
            className={cn(inputCls, "w-auto")}
            value={date === today || date === yesterday ? date : "custom"}
            onChange={(e) => {
              if (e.target.value === "custom") (document.getElementById("add-date") as HTMLInputElement)?.showPicker?.();
              else setDate(e.target.value);
            }}
          >
            <option value={today}>Today</option>
            <option value={yesterday}>Yesterday</option>
            <option value="custom">{date && date !== today && date !== yesterday ? format(parseISO(date), "d MMM") : "Pick…"}</option>
          </select>
          <input id="add-date" type="date" className="sr-only" tabIndex={-1} max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>

        {/* Numpad */}
        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              onClick={() => press(k)}
              aria-label={k === "del" ? "Delete digit" : k === "." ? "Decimal point" : k}
              className="num grid h-13 cursor-pointer place-items-center rounded-2xl bg-bg-elevated text-xl font-medium ring-1 ring-border transition-transform active:scale-95 active:bg-card-hover"
            >
              {k === "del" ? <Delete className="size-5" /> : k}
            </button>
          ))}
        </div>

        <AnimatePresence>
          {error && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              className="text-center text-sm text-expense"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <div className="flex gap-2 pb-2">
          {editing && (
            <Button variant="danger" size="lg" onClick={onDelete}>
              Delete
            </Button>
          )}
          <Button id="add-save" size="lg" className="flex-1" onClick={onSave}>
            {editing ? "Save changes" : amount ? `Save ${formatINR(amount)}` : "Save"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function ChipRow({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { id: string; label: string }[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-2 text-xs font-medium text-fg-muted">{label}</p>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">
        {items.map((i) => (
          <button
            key={i.id}
            onClick={() => onChange(i.id)}
            aria-pressed={value === i.id}
            className={cn(
              "h-9 shrink-0 cursor-pointer rounded-full border px-3 text-sm transition-colors",
              value === i.id ? "border-accent bg-accent/10 text-fg" : "border-border text-fg-muted hover:text-fg",
            )}
          >
            {i.label}
          </button>
        ))}
      </div>
    </div>
  );
}
