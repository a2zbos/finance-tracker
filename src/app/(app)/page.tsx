"use client";

import { ArrowRight, CalendarClock, ChevronRight, Flame, Inbox, Plus, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { addDays, format } from "date-fns";
import { TrendArea } from "@/components/charts";
import { IconTile } from "@/components/icon";
import { Item, Stagger } from "@/components/motion";
import { TxnRow } from "@/components/txn-row";
import { Button, Card, CardTitle, CountUp, Empty, Money, Progress, Ring, Skeleton } from "@/components/ui";
import { relativeDue } from "@/lib/dates";
import {
  budgetStatuses,
  dailySpend,
  goalProgress,
  loggingStreak,
  monthTotals,
  netWorth,
  netWorthSeries,
  safeToSpendToday,
  spendByCategory,
} from "@/lib/finance";
import { useData } from "@/lib/hooks";
import { needsReview } from "@/lib/review";
import { formatINR } from "@/lib/money";
import { ui } from "@/lib/ui-store";

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function HomePage() {
  const data = useData();

  const v = useMemo(() => {
    if (!data) return null;
    const { transactions: txns, budgets, rules, categories, accounts, holdings } = data;
    const month = monthTotals(txns);
    const budgetTotal = budgets.reduce((a, b) => a + b.amount, 0);
    const budgetedSpend = budgetStatuses(budgets, categories, txns).reduce((a, s) => a + s.spent, 0);
    const byCat = [...spendByCategory(txns).entries()].sort((a, b) => b[1] - a[1]);
    const weekAhead = format(addDays(new Date(), 7), "yyyy-MM-dd");
    return {
      month,
      budgetTotal,
      budgetedSpend,
      safe: safeToSpendToday(budgets, txns, rules),
      nw: netWorth(accounts, txns, holdings),
      nwSeries: netWorthSeries(accounts, txns, holdings, data.snapshots),
      daily: dailySpend(txns, 30),
      topCats: byCat.slice(0, 5),
      upcoming: rules.filter((r) => r.active && r.type === "expense" && r.next_due <= weekAhead).slice(0, 4),
      streak: loggingStreak(txns),
      recent: txns.slice(0, 6),
      toReview: needsReview(txns, data.catById).length,
    };
  }, [data]);

  if (!data || !v) return <HomeSkeleton />;

  const budgetPct = v.budgetTotal ? v.budgetedSpend / v.budgetTotal : 0;
  const nwChange = v.nwSeries.length > 1 ? v.nwSeries.at(-1)!.value - v.nwSeries.at(-2)!.value : 0;

  return (
    <Stagger className="space-y-4">
      <Item className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-fg-muted">{greeting()}</p>
          <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">{format(new Date(), "MMMM")} so far</h1>
        </div>
        {v.streak > 1 && (
          <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-warn/12 px-3 text-sm font-medium text-warn">
            <Flame className="size-4" aria-hidden /> {v.streak}-day streak
          </span>
        )}
      </Item>

      {v.toReview > 0 && (
        <Item>
          <Link
            href="/review"
            className="flex items-center gap-3 rounded-card bg-warn/10 px-4 py-3 ring-1 ring-warn/25 transition-colors hover:bg-warn/15"
          >
            <Inbox className="size-5 shrink-0 text-warn" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                {v.toReview} auto-added {v.toReview === 1 ? "transaction needs" : "transactions need"} a quick check
              </span>
              <span className="block text-sm text-fg-muted">Pick the account or category the bank alert didn’t make clear.</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-fg-subtle" aria-hidden />
          </Link>
        </Item>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Hero: month spend */}
        <Item className="lg:col-span-2">
          <Card className="relative overflow-hidden">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-fg-muted">Spent this month</p>
                <CountUp value={v.month.expense} className="mt-1 block text-4xl font-semibold sm:text-5xl" />
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                  <span className="text-fg-muted">
                    In <Money value={v.month.income} className="ml-1 text-fg" />
                  </span>
                  <span className="text-fg-muted">
                    Saved{" "}
                    <Money value={v.month.saved} className={v.month.saved >= 0 ? "ml-1 text-income" : "ml-1 text-expense"} sign="auto" />
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-5">
                <Ring
                  value={budgetPct}
                  color={budgetPct >= 1 ? "var(--expense)" : budgetPct >= 0.8 ? "var(--warn)" : "var(--accent)"}
                  label={`${Math.round(budgetPct * 100)}% of budget used`}
                >
                  <div>
                    <div className="num text-2xl font-semibold">{Math.round(budgetPct * 100)}%</div>
                    <div className="text-[11px] text-fg-muted">of budget</div>
                  </div>
                </Ring>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-accent/10 px-4 py-3 ring-1 ring-accent/20">
              <div>
                <p className="text-xs font-medium text-fg-muted">Safe to spend today</p>
                <Money value={v.safe} className="text-xl font-semibold text-accent" />
              </div>
              <Button size="sm" onClick={() => ui.openAdd()} className="lg:hidden">
                <Plus className="size-4" /> Log
              </Button>
            </div>
          </Card>
        </Item>

        {/* Net worth */}
        <Item>
          <Card className="h-full">
            <CardTitle action={<Link href="/wealth" className="text-xs text-fg-muted hover:text-fg">Details</Link>}>Net worth</CardTitle>
            <CountUp value={v.nw.net} className="text-3xl font-semibold" />
            <p className={`mt-1 inline-flex items-center gap-1 text-sm ${nwChange >= 0 ? "text-income" : "text-expense"}`}>
              {nwChange >= 0 ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
              <Money value={nwChange} sign="auto" /> <span className="text-fg-muted">this month</span>
            </p>
            <div className="mt-3">
              <TrendArea id="nw" name="Net worth" data={v.nwSeries} height={120} color="var(--info)" />
            </div>
          </Card>
        </Item>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Daily spend */}
        <Item className="lg:col-span-2">
          <Card>
            <CardTitle>Daily spending · last 30 days</CardTitle>
            <TrendArea id="daily" name="Daily spending" data={v.daily} />
          </Card>
        </Item>

        {/* Where it went */}
        <Item>
          <Card className="h-full">
            <CardTitle action={<Link href="/plan" className="text-xs text-fg-muted hover:text-fg">Budgets</Link>}>Where it went</CardTitle>
            {v.topCats.length === 0 ? (
              <p className="text-sm text-fg-muted">Nothing spent yet this month. Nice.</p>
            ) : (
              <ul className="space-y-3.5">
                {v.topCats.map(([id, amt]) => {
                  const c = data.catById.get(id);
                  return (
                    <li key={id} className="flex items-center gap-3">
                      <IconTile name={c?.icon ?? "circle-dot"} color={c?.color ?? "#64748b"} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex justify-between gap-2 text-sm">
                          <span className="truncate">{c?.name}</span>
                          <Money value={amt} className="text-fg-muted" />
                        </div>
                        <Progress value={amt / v.topCats[0][1]} color={c?.color} label={`${c?.name} share`} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </Item>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Recent */}
        <Item className="lg:col-span-2">
          <Card className="p-0 sm:p-0">
            <div className="px-4 pt-4 sm:px-5 sm:pt-5">
              <CardTitle
                action={
                  <Link href="/activity" className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg">
                    All activity <ArrowRight className="size-3.5" />
                  </Link>
                }
              >
                Recent
              </CardTitle>
            </div>
            {v.recent.length === 0 ? (
              <Empty icon={<Plus />} title="No transactions yet" body="Log your first expense. It takes about three taps." action={<Button onClick={() => ui.openAdd()}>Add one</Button>} />
            ) : (
              <div className="divide-y divide-border pb-2">
                {v.recent.map((t) => (
                  <TxnRow
                    key={t.id}
                    t={t}
                    category={t.category_id ? data.catById.get(t.category_id) : undefined}
                    account={data.accById.get(t.account_id)}
                    toAccount={t.to_account_id ? data.accById.get(t.to_account_id) : undefined}
                    swipe={false}
                  />
                ))}
              </div>
            )}
          </Card>
        </Item>

        <div className="space-y-4">
          {/* Upcoming bills */}
          <Item>
            <Card>
              <CardTitle action={<Link href="/plan?tab=bills" className="text-xs text-fg-muted hover:text-fg">All bills</Link>}>Next 7 days</CardTitle>
              {v.upcoming.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-fg-muted">
                  <CalendarClock className="size-4" aria-hidden /> No bills due this week.
                </p>
              ) : (
                <ul className="space-y-3">
                  {v.upcoming.map((r) => {
                    const c = r.category_id ? data.catById.get(r.category_id) : undefined;
                    return (
                      <li key={r.id} className="flex items-center gap-3">
                        <IconTile name={c?.icon ?? "repeat"} color={c?.color ?? "#38bdf8"} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{r.name}</p>
                          <p className="text-xs text-fg-muted">{relativeDue(r.next_due)}</p>
                        </div>
                        <Money value={r.amount} className="text-sm" />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </Item>

          {/* Goals */}
          <Item>
            <Card>
              <CardTitle action={<Link href="/plan?tab=goals" className="text-xs text-fg-muted hover:text-fg">Goals</Link>}>Saving for</CardTitle>
              <ul className="space-y-4">
                {data.goals.slice(0, 3).map((g) => {
                  const p = goalProgress(g, data.contributions);
                  return (
                    <li key={g.id}>
                      <div className="mb-1.5 flex items-center gap-2 text-sm">
                        <IconTile name={g.icon} color={g.color} size="sm" />
                        <span className="flex-1 truncate font-medium">{g.name}</span>
                        <span className="num text-xs text-fg-muted">
                          {formatINR(p.saved, { decimals: false })} / {formatINR(g.target, { decimals: false })}
                        </span>
                      </div>
                      <Progress value={p.pct} color={g.color} label={`${g.name} progress`} />
                    </li>
                  );
                })}
                {data.goals.length === 0 && <p className="text-sm text-fg-muted">No goals yet. Bike? Trip? Emergency fund?</p>}
              </ul>
            </Card>
          </Item>
        </div>
      </div>
    </Stagger>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <Skeleton className="h-14 w-56" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-64 lg:col-span-2" />
        <Skeleton className="h-64" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-56 lg:col-span-2" />
        <Skeleton className="h-56" />
      </div>
    </div>
  );
}
