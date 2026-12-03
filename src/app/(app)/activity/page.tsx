"use client";

import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { TxnRow } from "@/components/txn-row";
import { Card, Empty, Money, PageHeader, Segmented, Skeleton, inputCls } from "@/components/ui";
import { dayLabel, monthOf, ymd } from "@/lib/dates";
import type { Transaction } from "@/lib/db/types";
import { useData } from "@/lib/hooks";
import { cn } from "@/lib/utils";

type Row = { kind: "day"; key: string; label: string; net: number } | { kind: "txn"; key: string; t: Transaction };

export default function ActivityPage() {
  const data = useData();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim().toLowerCase());
  const [type, setType] = useState<"all" | Transaction["type"]>("all");
  const [cat, setCat] = useState("all");
  const [month, setMonth] = useState("all");
  const [acc, setAcc] = useState("all");
  const [showFilters, setShowFilters] = useState(false);

  const months = useMemo(() => {
    const s = new Set<string>();
    data?.transactions.forEach((t) => s.add(monthOf(t.occurred_at)));
    return [...s].sort().reverse();
  }, [data]);

  const { rows, income, expense, count } = useMemo(() => {
    const rows: Row[] = [];
    let income = 0;
    let expense = 0;
    let count = 0;
    if (!data) return { rows, income, expense, count };
    let currentDay = "";
    let dayHeader: Extract<Row, { kind: "day" }> | null = null;
    for (const t of data.transactions) {
      if (type !== "all" && t.type !== type) continue;
      if (cat !== "all" && t.category_id !== cat) continue;
      if (acc !== "all" && t.account_id !== acc && t.to_account_id !== acc) continue;
      if (month !== "all" && monthOf(t.occurred_at) !== month) continue;
      if (query) {
        const c = t.category_id ? data.catById.get(t.category_id)?.name ?? "" : "";
        if (!`${t.note} ${c} ${t.tags.join(" ")}`.toLowerCase().includes(query)) continue;
      }
      const day = ymd(parseISO(t.occurred_at));
      if (day !== currentDay) {
        currentDay = day;
        dayHeader = { kind: "day", key: `d-${day}`, label: dayLabel(t.occurred_at), net: 0 };
        rows.push(dayHeader);
      }
      if (t.type === "income") {
        income += t.amount;
        dayHeader!.net += t.amount;
      } else if (t.type === "expense") {
        expense += t.amount;
        dayHeader!.net -= t.amount;
      }
      count++;
      rows.push({ kind: "txn", key: t.id, t });
    }
    return { rows, income, expense, count };
  }, [data, type, cat, acc, month, query]);

  const [margin, setMargin] = useState(0);
  const listRef = useCallback((el: HTMLDivElement | null) => {
    if (el) setMargin(el.getBoundingClientRect().top + window.scrollY);
  }, []);
  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: (i) => (rows[i].kind === "day" ? 44 : 66),
    overscan: 10,
    scrollMargin: margin,
    getItemKey: (i) => rows[i].key,
  });

  const activeFilters = [cat, month, acc].filter((x) => x !== "all").length;

  return (
    <div>
      <PageHeader
        title="Activity"
        subtitle={
          data ? (
            <>
              {count} transactions · <Money value={expense} className="text-expense" /> out ·{" "}
              <Money value={income} className="text-income" /> in
            </>
          ) : null
        }
      />

      <div className="glass sticky top-[calc(var(--safe-top)+3.5rem)] z-20 -mx-4 mb-3 space-y-3 border-b border-border px-4 py-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search notes, categories, tags"
              aria-label="Search transactions"
              className={cn(inputCls, "pl-9")}
            />
            {q && (
              <button aria-label="Clear search" onClick={() => setQ("")} className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 cursor-pointer place-items-center text-fg-muted">
                <X className="size-4" />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowFilters((s) => !s)}
            aria-expanded={showFilters}
            aria-label="Filters"
            className={cn(
              "relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-border",
              showFilters && "border-accent text-accent",
            )}
          >
            <SlidersHorizontal className="size-4" />
            {activeFilters > 0 && (
              <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-accent text-[10px] font-bold text-accent-fg">
                {activeFilters}
              </span>
            )}
          </button>
        </div>
        <Segmented
          id="act-type"
          value={type}
          onChange={setType}
          options={[
            { value: "all", label: "All" },
            { value: "expense", label: "Out" },
            { value: "income", label: "In" },
            { value: "transfer", label: "Moves" },
          ]}
        />
        {showFilters && data && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select aria-label="Month" className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="all">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {format(parseISO(`${m}-01`), "MMMM yyyy")}
                </option>
              ))}
            </select>
            <select aria-label="Category" className={inputCls} value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">All categories</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select aria-label="Account" className={inputCls} value={acc} onChange={(e) => setAcc(e.target.value)}>
              <option value="all">All accounts</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!data ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <Empty icon={<Search />} title="Nothing matches" body="Try a different search or clear the filters." />
        </Card>
      ) : (
        <Card className="overflow-hidden p-0 sm:p-0">
          <p className="sr-only">Swipe a transaction left to delete it, or tap to edit.</p>
          <div ref={listRef} style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const row = rows[vi.index];
              return (
                <div
                  key={vi.key}
                  data-index={vi.index}
                  ref={virtualizer.measureElement}
                  className="absolute inset-x-0 top-0"
                  style={{ transform: `translateY(${vi.start - virtualizer.options.scrollMargin}px)` }}
                >
                  {row.kind === "day" ? (
                    <div className="flex h-11 items-end justify-between border-t border-border bg-bg-elevated/60 px-4 pb-2 text-xs font-semibold tracking-wide text-fg-muted first:border-t-0">
                      <span>{row.label}</span>
                      <Money value={row.net} sign="auto" className={row.net >= 0 ? "text-income" : ""} />
                    </div>
                  ) : (
                    <TxnRow
                      t={row.t}
                      category={row.t.category_id ? data.catById.get(row.t.category_id) : undefined}
                      account={data.accById.get(row.t.account_id)}
                      toAccount={row.t.to_account_id ? data.accById.get(row.t.to_account_id) : undefined}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
