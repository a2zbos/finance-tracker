"use client";

import { ArrowLeftRight, CheckCheck, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { IconTile } from "@/components/icon";
import { Button, Card, Empty, Field, Money, PageHeader, Skeleton, inputCls } from "@/components/ui";
import { dayLabel } from "@/lib/dates";
import { remove, restore, save } from "@/lib/db/repo";
import type { Transaction } from "@/lib/db/types";
import { useData, type AppData } from "@/lib/hooks";
import { formatINR } from "@/lib/money";
import { needsReview, reviewReasons, reviewedTags } from "@/lib/review";
import { cn } from "@/lib/utils";

const SOURCE: Record<string, string> = { sms: "SMS", email: "email", share: "shared SMS", paste: "pasted SMS" };

/** Auto-added transactions the app wasn't sure about: pick the account/category and confirm. */
export default function ReviewPage() {
  const data = useData();
  const pending = useMemo(() => (data ? needsReview(data.transactions, data.catById) : []), [data]);
  const [busy, setBusy] = useState(false);

  if (!data) return <Skeleton className="h-96" />;

  async function confirmAll() {
    setBusy(true);
    try {
      for (const t of pending) await save("transactions", { ...t, tags: reviewedTags(t.tags) });
      toast.success(`Confirmed ${pending.length} ${pending.length === 1 ? "transaction" : "transactions"}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Review"
        subtitle="Auto-added from bank alerts, but the app wasn’t sure about the account or category."
        action={
          pending.length > 1 ? (
            <Button variant="outline" size="sm" onClick={confirmAll} disabled={busy}>
              <CheckCheck className="size-4" /> Confirm all
            </Button>
          ) : undefined
        }
      />
      {pending.length === 0 ? (
        <Card>
          <Empty
            icon={<CheckCheck />}
            title="All caught up"
            body="Anything auto-added from a bank SMS or email that needs a second look shows up here."
            action={
              <Link href="/">
                <Button variant="outline">Back home</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {pending.map((t) => (
              <motion.li
                key={t.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
              >
                <ReviewItem t={t} data={data} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function ReviewItem({ t, data }: { t: Transaction; data: AppData }) {
  const reasons = reviewReasons(t, data.catById);
  const [accountId, setAccountId] = useState(t.account_id);
  const [categoryId, setCategoryId] = useState(t.category_id ?? "");
  const category = categoryId ? data.catById.get(categoryId) : undefined;
  const source = t.tags.map((x) => SOURCE[x]).find(Boolean);
  const isTransfer = t.type === "transfer";
  const cats = data.categories.filter((c) => c.kind === t.type);

  async function confirm() {
    try {
      await save("transactions", {
        ...t,
        account_id: accountId,
        category_id: isTransfer ? null : categoryId || null,
        tags: reviewedTags(t.tags),
      });
      toast.success(`Confirmed ${formatINR(t.amount)} · ${t.note}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    }
  }

  async function del() {
    await remove("transactions", t.id);
    toast("Deleted", { action: { label: "Undo", onClick: () => restore("transactions", t.id) } });
  }

  return (
    <Card aria-label={`${t.note}, ${formatINR(t.amount)}`}>
      <div className="flex items-center gap-3">
        {isTransfer ? (
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-info/15 text-info">
            <ArrowLeftRight className="size-5" />
          </span>
        ) : (
          <IconTile name={category?.icon ?? "circle-dot"} color={category?.color ?? "#64748b"} />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{t.note}</p>
          <p className="truncate text-xs text-fg-muted">
            {dayLabel(t.occurred_at)}, {format(parseISO(t.occurred_at), "h:mm a")}
            {source && ` · from ${source}`}
          </p>
        </div>
        <Money value={t.amount} sign={t.type === "income" ? "income" : t.type === "expense" ? "expense" : "none"} className="shrink-0 font-semibold" />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {reasons.map((r) => (
          <span key={r} className="rounded-full bg-warn/12 px-2.5 py-0.5 text-xs font-medium text-warn">
            {r === "account" ? "Which account?" : "Which category?"}
          </span>
        ))}
      </div>

      <div className={cn("mt-3 grid gap-3", !isTransfer && "sm:grid-cols-2")}>
        <Field label={isTransfer ? "From" : t.type === "income" ? "Into" : "Paid from"}>
          <select className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {data.accounts
              .filter((a) => !isTransfer || a.id !== t.to_account_id)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.last4.length ? ` (••${a.last4[0]})` : ""}
                </option>
              ))}
          </select>
        </Field>
        {!isTransfer && (
          <Field label="Category">
            <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">None</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      <div className="mt-4 flex gap-2">
        <Button variant="ghost" onClick={del} aria-label={`Delete ${t.note}`}>
          <Trash2 className="size-4" />
        </Button>
        <Button className="flex-1" onClick={confirm}>
          Looks right
        </Button>
      </div>
    </Card>
  );
}
