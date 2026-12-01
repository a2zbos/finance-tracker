"use client";

import { AlertTriangle, CalendarClock, PiggyBank, Plus, Target } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { BudgetSheet, ContributeSheet, GoalSheet, RuleSheet } from "@/components/forms";
import { IconTile } from "@/components/icon";
import { Item, Stagger } from "@/components/motion";
import { Button, Card, Empty, Money, PageHeader, Progress, Segmented, Skeleton } from "@/components/ui";
import { relativeDue } from "@/lib/dates";
import { save } from "@/lib/db/repo";
import type { Budget, Goal, RecurringRule } from "@/lib/db/types";
import { budgetStatuses, goalProgress, monthlyCost } from "@/lib/finance";
import { useData } from "@/lib/hooks";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { daysLeftInMonth } from "@/lib/dates";

type Tab = "budgets" | "goals" | "bills";

export default function PlanPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Plan />
    </Suspense>
  );
}

function Plan() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (["budgets", "goals", "bills"].includes(params.get("tab") ?? "") ? params.get("tab") : "budgets") as Tab;
  const setTab = (t: Tab) => router.replace(t === "budgets" ? "/plan" : `/plan?tab=${t}`, { scroll: false });

  return (
    <div>
      <PageHeader title="Plan" subtitle="Budgets, goals and the bills that come back every month." />
      <Segmented
        id="plan-tab"
        className="mb-5 max-w-md"
        value={tab}
        onChange={setTab}
        options={[
          { value: "budgets", label: "Budgets" },
          { value: "goals", label: "Goals" },
          { value: "bills", label: "Bills" },
        ]}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] } }}
          exit={{ opacity: 0, x: -8, transition: { duration: 0.12 } }}
        >
          {tab === "budgets" ? <Budgets /> : tab === "goals" ? <Goals /> : <Bills />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ---------------- Budgets ---------------- */
function Budgets() {
  const data = useData();
  const [editing, setEditing] = useState<Budget | null>(null);
  const [open, setOpen] = useState(false);
  const statuses = useMemo(() => (data ? budgetStatuses(data.budgets, data.categories, data.transactions) : []), [data]);
  if (!data) return <Skeleton className="h-80" />;

  const total = statuses.reduce((a, s) => a + s.budget.amount, 0);
  const spent = statuses.reduce((a, s) => a + s.spent, 0);
  const days = daysLeftInMonth();

  return (
    <>
      <Card className="mb-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-fg-muted">Left to spend in {format(new Date(), "MMMM")}</p>
            <Money value={total - spent} sign="auto" className={cn("text-3xl font-semibold", total - spent < 0 && "text-expense")} />
            <p className="mt-1 text-sm text-fg-muted">
              {formatINR(spent, { decimals: false })} of {formatINR(total, { decimals: false })} · {days} {days === 1 ? "day" : "days"} left
            </p>
          </div>
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="size-4" /> Budget
          </Button>
        </div>
        <Progress className="mt-4 h-2.5" value={total ? spent / total : 0} color={spent > total ? "var(--expense)" : "var(--accent)"} label="Total budget used" />
      </Card>

      {statuses.length === 0 ? (
        <Card>
          <Empty icon={<PiggyBank />} title="No budgets yet" body="Set a monthly limit for the categories that get out of hand, like food delivery." />
        </Card>
      ) : (
        <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {statuses.map((s) => (
            <Item key={s.budget.id}>
              <button
                onClick={() => {
                  setEditing(s.budget);
                  setOpen(true);
                }}
                className="w-full cursor-pointer rounded-card border border-border bg-card p-4 text-left transition-colors hover:bg-card-hover"
              >
                <div className="flex items-center gap-3">
                  <IconTile name={s.category?.icon ?? "circle-dot"} color={s.category?.color ?? "#64748b"} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{s.category?.name}</p>
                    <p className="text-xs text-fg-muted">
                      <span className="num">{formatINR(s.spent, { decimals: false })}</span> of{" "}
                      <span className="num">{formatINR(s.budget.amount, { decimals: false })}</span>
                    </p>
                  </div>
                  {s.level !== "ok" && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                        s.level === "over" ? "bg-expense/15 text-expense" : "bg-warn/15 text-warn",
                      )}
                    >
                      <AlertTriangle className="size-3" aria-hidden /> {s.level === "over" ? "Over" : "Close"}
                    </span>
                  )}
                </div>
                <Progress
                  className="mt-3"
                  value={s.pct}
                  color={s.level === "over" ? "var(--expense)" : s.level === "warn" ? "var(--warn)" : s.category?.color}
                  label={`${s.category?.name} budget used`}
                />
                <p className={cn("mt-2 text-sm", s.left < 0 ? "text-expense" : "text-fg-muted")}>
                  {s.left >= 0 ? (
                    <>
                      <span className="num text-fg">{formatINR(s.left, { decimals: false })}</span> left ·{" "}
                      <span className="num">{formatINR(Math.floor(s.left / days), { decimals: false })}</span>/day
                    </>
                  ) : (
                    <>
                      Over by <span className="num">{formatINR(-s.left, { decimals: false })}</span>
                    </>
                  )}
                </p>
              </button>
            </Item>
          ))}
        </Stagger>
      )}
      <BudgetSheet open={open} onOpenChange={setOpen} budget={editing} />
    </>
  );
}

/* ---------------- Goals ---------------- */
function Goals() {
  const data = useData();
  const [editing, setEditing] = useState<Goal | null>(null);
  const [open, setOpen] = useState(false);
  const [contrib, setContrib] = useState<Goal | null>(null);
  if (!data) return <Skeleton className="h-80" />;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus className="size-4" /> Goal
        </Button>
      </div>
      {data.goals.length === 0 ? (
        <Card>
          <Empty icon={<Target />} title="No goals yet" body="A bike, a trip, an emergency fund. Name it and watch it fill up." />
        </Card>
      ) : (
        <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.goals.map((g) => {
            const p = goalProgress(g, data.contributions);
            return (
              <Item key={g.id}>
                <Card className="flex h-full flex-col">
                  <button
                    className="flex cursor-pointer items-center gap-3 text-left"
                    onClick={() => {
                      setEditing(g);
                      setOpen(true);
                    }}
                    aria-label={`Edit ${g.name}`}
                  >
                    <IconTile name={g.icon} color={g.color} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{g.name}</p>
                      <p className="text-xs text-fg-muted">
                        {g.target_date ? `By ${format(parseISO(g.target_date), "MMM yyyy")}` : "No deadline"}
                      </p>
                    </div>
                    <span className="num text-lg font-semibold">{Math.round(p.pct * 100)}%</span>
                  </button>
                  <Progress className="mt-4 h-2.5" value={p.pct} color={g.color} label={`${g.name} progress`} />
                  <div className="mt-2 flex justify-between text-sm">
                    <Money value={p.saved} />
                    <span className="text-fg-muted">
                      of <Money value={g.target} />
                    </span>
                  </div>
                  <p className="mt-3 flex-1 text-sm text-fg-muted">
                    {p.left === 0
                      ? "Done. Treat yourself (responsibly)."
                      : p.neededPerMonth
                        ? `Save ${formatINR(p.neededPerMonth, { decimals: false })}/month to hit it on time.`
                        : p.monthsToGo
                          ? `At your pace, about ${p.monthsToGo} ${p.monthsToGo === 1 ? "month" : "months"} to go.`
                          : "Add money to see a projection."}
                  </p>
                  <Button variant="outline" className="mt-4" onClick={() => setContrib(g)}>
                    <Plus className="size-4" /> Add money
                  </Button>
                </Card>
              </Item>
            );
          })}
        </Stagger>
      )}
      <GoalSheet open={open} onOpenChange={setOpen} goal={editing} />
      <ContributeSheet open={!!contrib} onOpenChange={(o) => !o && setContrib(null)} goal={contrib} />
    </>
  );
}

/* ---------------- Bills ---------------- */
function Bills() {
  const data = useData();
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [open, setOpen] = useState(false);
  if (!data) return <Skeleton className="h-80" />;
  const active = data.rules.filter((r) => r.active);
  const subs = active.filter((r) => r.is_subscription);
  const subsMonthly = subs.reduce((a, r) => a + monthlyCost(r), 0);
  const allMonthly = active.reduce((a, r) => a + (r.type === "expense" ? monthlyCost(r) : 0), 0);

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-fg-muted">Subscriptions / month</p>
          <Money value={subsMonthly} className="text-2xl font-semibold" />
          <p className="mt-1 text-xs text-fg-muted">
            <span className="num">{formatINR(subsMonthly * 12, { decimals: false })}</span> a year across {subs.length}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-fg-muted">All fixed costs / month</p>
          <Money value={allMonthly} className="text-2xl font-semibold" />
        </Card>
        <Card className="flex items-center justify-center">
          <Button
            className="w-full"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="size-4" /> Bill or subscription
          </Button>
        </Card>
      </div>

      {data.rules.length === 0 ? (
        <Card>
          <Empty icon={<CalendarClock />} title="No bills yet" body="Add rent, Netflix, gym. They'll log themselves on the due date." />
        </Card>
      ) : (
        <Card className="divide-y divide-border p-0 sm:p-0">
          {data.rules.map((r) => {
            const c = r.category_id ? data.catById.get(r.category_id) : undefined;
            return (
              <div key={r.id} className={cn("flex min-h-16 items-center gap-3 px-4 py-2.5", !r.active && "opacity-50")}>
                <button
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  onClick={() => {
                    setEditing(r);
                    setOpen(true);
                  }}
                >
                  <IconTile name={c?.icon ?? "repeat"} color={c?.color ?? "#38bdf8"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.name}</span>
                    <span className="block text-xs text-fg-muted">
                      {r.active ? relativeDue(r.next_due) : "Paused"} · {r.cadence}
                      {r.auto_log ? " · auto" : ""}
                    </span>
                  </span>
                  <Money value={r.amount} className="font-medium" />
                </button>
                <label className="relative inline-flex cursor-pointer items-center" title={r.active ? "Pause" : "Resume"}>
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={r.active}
                    onChange={(e) => save("recurring_rules", { ...r, active: e.target.checked })}
                    aria-label={`${r.name} active`}
                  />
                  <span className="h-6 w-10 rounded-full bg-border-strong transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--ring)]" />
                  <span className="absolute left-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
                </label>
              </div>
            );
          })}
        </Card>
      )}
      <RuleSheet open={open} onOpenChange={setOpen} rule={editing} />
    </>
  );
}
