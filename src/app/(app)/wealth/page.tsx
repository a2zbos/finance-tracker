"use client";

import { ChevronRight, Plus, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TrendArea } from "@/components/charts";
import { AccountSheet, HOLDING_LABEL, HoldingSheet, KIND_LABEL } from "@/components/forms";
import { IconTile } from "@/components/icon";
import { Item, Stagger } from "@/components/motion";
import { Button, Card, CardTitle, CountUp, Empty, Money, PageHeader, Skeleton } from "@/components/ui";
import { ym } from "@/lib/dates";
import { save } from "@/lib/db/repo";
import type { Account, Holding } from "@/lib/db/types";
import { balances, netWorth, netWorthSeries } from "@/lib/finance";
import { useData } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export default function WealthPage() {
  const data = useData();
  const [accOpen, setAccOpen] = useState(false);
  const [acc, setAcc] = useState<Account | null>(null);
  const [hOpen, setHOpen] = useState(false);
  const [holding, setHolding] = useState<Holding | null>(null);

  const v = useMemo(() => {
    if (!data) return null;
    const nw = netWorth(data.accounts, data.transactions, data.holdings);
    return {
      nw,
      bal: balances(data.accounts, data.transactions),
      series: netWorthSeries(data.accounts, data.transactions, data.holdings, data.snapshots, 12),
      invested: data.holdings.reduce((a, h) => a + h.invested, 0),
      current: data.holdings.reduce((a, h) => a + h.current_value, 0),
      sip: data.holdings.reduce((a, h) => a + (h.sip_amount ?? 0), 0),
    };
  }, [data]);

  // Keep one snapshot per month so history survives later edits to holdings.
  useEffect(() => {
    if (!data || !v) return;
    const month = ym(new Date());
    const existing = data.snapshots.find((s) => s.month === month);
    if (existing && existing.assets === v.nw.assets && existing.liabilities === v.nw.liabilities) return;
    const t = setTimeout(() => {
      save("net_worth_snapshots", { id: existing?.id, month, assets: v.nw.assets, liabilities: v.nw.liabilities });
    }, 1500);
    return () => clearTimeout(t);
  }, [data, v]);

  if (!data || !v) return <Skeleton className="h-96" />;

  const gain = v.current - v.invested;
  const yoy = v.series.length > 1 ? v.series.at(-1)!.value - v.series[0].value : 0;

  return (
    <Stagger>
      <PageHeader title="Wealth" subtitle="Everything you own minus everything you owe." />

      <div className="grid gap-4 lg:grid-cols-3">
        <Item className="lg:col-span-2">
          <Card>
            <p className="text-sm text-fg-muted">Net worth</p>
            <CountUp value={v.nw.net} className="mt-1 block text-4xl font-semibold" />
            <p className={cn("mt-1 inline-flex items-center gap-1 text-sm", yoy >= 0 ? "text-income" : "text-expense")}>
              {yoy >= 0 ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
              <Money value={yoy} sign="auto" /> <span className="text-fg-muted">over 12 months</span>
            </p>
            <div className="mt-4">
              <TrendArea id="nw12" name="Net worth" data={v.series} height={220} color="var(--info)" />
            </div>
          </Card>
        </Item>
        <Item className="grid gap-4">
          <Card>
            <p className="text-sm text-fg-muted">Assets</p>
            <Money value={v.nw.assets} className="text-2xl font-semibold" />
          </Card>
          <Card>
            <p className="text-sm text-fg-muted">Liabilities</p>
            <Money value={-v.nw.liabilities} sign="auto" className="text-2xl font-semibold text-expense" />
          </Card>
          <Card>
            <p className="text-sm text-fg-muted">Investments</p>
            <Money value={v.current} className="text-2xl font-semibold" />
            <p className={cn("text-sm", gain >= 0 ? "text-income" : "text-expense")}>
              <Money value={gain} sign="auto" /> ({v.invested ? ((gain / v.invested) * 100).toFixed(1) : "0"}%)
              {v.sip > 0 && (
                <span className="text-fg-muted">
                  {" "}
                  · SIP <Money value={v.sip} />
                  /mo
                </span>
              )}
            </p>
          </Card>
        </Item>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Item>
          <Card className="p-0 sm:p-0">
            <div className="px-4 pt-4 sm:px-5 sm:pt-5">
              <CardTitle
                action={
                  <Button size="sm" variant="ghost" onClick={() => { setAcc(null); setAccOpen(true); }}>
                    <Plus className="size-4" /> Account
                  </Button>
                }
              >
                Accounts
              </CardTitle>
            </div>
            {data.accounts.length === 0 ? (
              <Empty icon={<Wallet />} title="No accounts" body="Add your bank, cash and UPI wallets." />
            ) : (
              <ul className="divide-y divide-border pb-2">
                {data.accounts.map((a) => {
                  const b = v.bal.get(a.id) ?? 0;
                  return (
                    <li key={a.id}>
                      <Link
                        href={`/accounts?id=${a.id}`}
                        className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-card-hover sm:px-5"
                      >
                        <IconTile name={a.icon} color={a.color} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{a.name}</span>
                          <span className="block text-xs text-fg-muted">{KIND_LABEL[a.kind]}</span>
                        </span>
                        <Money value={b} sign="auto" className={cn("font-medium", b < 0 && "text-expense")} />
                        <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </Item>

        <Item>
          <Card className="p-0 sm:p-0">
            <div className="px-4 pt-4 sm:px-5 sm:pt-5">
              <CardTitle
                action={
                  <Button size="sm" variant="ghost" onClick={() => { setHolding(null); setHOpen(true); }}>
                    <Plus className="size-4" /> Investment
                  </Button>
                }
              >
                Investments
              </CardTitle>
            </div>
            {data.holdings.length === 0 ? (
              <Empty icon={<TrendingUp />} title="No investments yet" body="Track mutual funds, stocks, EPF and FDs. Update values whenever you check them." />
            ) : (
              <ul className="divide-y divide-border pb-2">
                {data.holdings.map((h) => {
                  const g = h.current_value - h.invested;
                  const pct = h.invested ? (g / h.invested) * 100 : 0;
                  return (
                    <li key={h.id}>
                      <button
                        onClick={() => { setHolding(h); setHOpen(true); }}
                        className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-card-hover sm:px-5"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{h.name}</span>
                          <span className="block text-xs text-fg-muted">
                            {HOLDING_LABEL[h.kind]}
                            {h.sip_amount ? " · SIP" : ""}
                          </span>
                        </span>
                        <span className="text-right">
                          <Money value={h.current_value} className="block font-medium" />
                          <span className={cn("num text-xs", g >= 0 ? "text-income" : "text-expense")}>
                            {g >= 0 ? "+" : "−"}
                            {Math.abs(pct).toFixed(1)}%
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </Item>
      </div>

      <AccountSheet open={accOpen} onOpenChange={setAccOpen} account={acc} />
      <HoldingSheet open={hOpen} onOpenChange={setHOpen} holding={holding} />
    </Stagger>
  );
}
