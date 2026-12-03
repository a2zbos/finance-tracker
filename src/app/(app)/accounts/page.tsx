"use client";

import { ArrowDownLeft, ArrowLeft, ArrowUpRight, MessageSquareText, Pencil, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { TrendArea } from "@/components/charts";
import { AccountSheet, KIND_LABEL } from "@/components/forms";
import { IconTile } from "@/components/icon";
import { Item, Stagger } from "@/components/motion";
import { TxnRow } from "@/components/txn-row";
import { Button, Card, CardTitle, CountUp, Empty, Money, Skeleton } from "@/components/ui";
import { dayLabel, ymd } from "@/lib/dates";
import { parseISO } from "date-fns";
import { accountSummary } from "@/lib/finance";
import { useData } from "@/lib/hooks";
import { ui } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

const PAGE = 60;

/** One account on its own: balance, this month's flow, history and every transaction that touched it. */
export default function AccountPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Account />
    </Suspense>
  );
}

function Account() {
  const id = useSearchParams().get("id");
  const data = useData();
  const [editOpen, setEditOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const account = id ? data?.accById.get(id) : undefined;
  const s = useMemo(() => (account && data ? accountSummary(account, data.transactions, 6) : null), [account, data]);

  const groups = useMemo(() => {
    if (!s) return [];
    const out: { day: string; label: string; items: typeof s.txns }[] = [];
    for (const t of s.txns.slice(0, shown)) {
      const day = ymd(parseISO(t.occurred_at));
      if (out.at(-1)?.day !== day) out.push({ day, label: dayLabel(t.occurred_at), items: [] });
      out.at(-1)!.items.push(t);
    }
    return out;
  }, [s, shown]);

  if (!data) return <Skeleton className="h-96" />;
  if (!account || !s) {
    return (
      <Empty
        icon={<Wallet />}
        title="Account not found"
        body="It may have been archived or deleted."
        action={
          <Link href="/wealth">
            <Button variant="outline">Back to Wealth</Button>
          </Link>
        }
      />
    );
  }

  const owes = account.kind === "credit_card" || account.kind === "loan";

  return (
    <Stagger className="space-y-4">
      <Item>
        <Link href="/wealth" className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
          <ArrowLeft className="size-4" aria-hidden /> Wealth
        </Link>
        <div className="mt-3 flex items-center gap-3">
          <IconTile name={account.icon} color={account.color} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold tracking-tight lg:text-3xl">{account.name}</h1>
            <p className="text-sm text-fg-muted">
              {KIND_LABEL[account.kind]}
              {account.last4.length > 0 && <span className="num"> · {account.last4.map((d) => `••${d}`).join(", ")}</span>}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)} aria-label="Edit account">
            <Pencil className="size-4" /> <span className="hidden sm:inline">Edit</span>
          </Button>
        </div>
      </Item>

      <div className="grid gap-4 lg:grid-cols-3">
        <Item className="lg:col-span-2">
          <Card>
            <p className="text-sm text-fg-muted">{owes ? "You owe" : "Balance"}</p>
            <CountUp
              value={owes ? Math.abs(s.balance) : s.balance}
              className={cn("mt-1 block text-4xl font-semibold", !owes && s.balance < 0 && "text-expense")}
            />
            <div className="mt-4">
              <TrendArea id={`acc-${account.id}`} name={`${account.name} balance`} data={s.series} height={180} color={account.color} />
            </div>
          </Card>
        </Item>
        <Item className="grid gap-4">
          <Card>
            <p className="flex items-center gap-1.5 text-sm text-fg-muted">
              <ArrowDownLeft className="size-4 text-income" aria-hidden /> In this month
            </p>
            <Money value={s.monthIn} className="text-2xl font-semibold" />
          </Card>
          <Card>
            <p className="flex items-center gap-1.5 text-sm text-fg-muted">
              <ArrowUpRight className="size-4 text-expense" aria-hidden /> Out this month
            </p>
            <Money value={s.monthOut} className="text-2xl font-semibold" />
          </Card>
        </Item>
      </div>

      {account.last4.length === 0 && account.kind !== "cash" && (
        <Item>
          <Card className="flex items-start gap-3">
            <MessageSquareText className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden />
            <div className="flex-1 text-sm">
              <p className="font-medium">Let bank alerts land here</p>
              <p className="mt-0.5 text-fg-muted">
                Add the last digits of this {account.kind === "credit_card" ? "card" : "account"} number (the “XX1234” in your bank SMS) so shared or forwarded alerts go to the right account.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
              Add digits
            </Button>
          </Card>
        </Item>
      )}

      <Item>
        <Card className="p-0 sm:p-0">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <CardTitle
              action={
                <Button size="sm" variant="ghost" onClick={() => ui.openAdd("expense", account.id)}>
                  <Plus className="size-4" /> Add
                </Button>
              }
            >
              Transactions <span className="num text-sm font-normal text-fg-muted">({s.txns.length})</span>
            </CardTitle>
          </div>
          {s.txns.length === 0 ? (
            <Empty icon={<Wallet />} title="Nothing here yet" body="Transactions paid from or into this account show up here." />
          ) : (
            <div className="pb-2">
              {groups.map((g) => (
                <section key={g.day} aria-label={g.label}>
                  <h3 className="px-4 pt-3 pb-1 text-xs font-medium text-fg-muted sm:px-5">{g.label}</h3>
                  {g.items.map((t) => (
                    <TxnRow
                      key={t.id}
                      t={t}
                      category={t.category_id ? data.catById.get(t.category_id) : undefined}
                      account={data.accById.get(t.account_id)}
                      toAccount={t.to_account_id ? data.accById.get(t.to_account_id) : undefined}
                    />
                  ))}
                </section>
              ))}
              {s.txns.length > shown && (
                <div className="px-4 pt-2 sm:px-5">
                  <Button variant="ghost" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
                    Show more
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      </Item>

      <AccountSheet open={editOpen} onOpenChange={setEditOpen} account={account} />
    </Stagger>
  );
}
