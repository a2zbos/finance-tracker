"use client";

import { Download, HardDrive, LogOut, Moon, Plus, RotateCcw, Sun, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ICON_NAMES, IconTile } from "@/components/icon";
import { SWATCHES } from "@/components/forms";
import { SyncPill } from "@/components/shell";
import { AutomationCard } from "@/components/automation";
import { Button, Card, CardTitle, Field, PageHeader, Segmented, Sheet, inputCls } from "@/components/ui";
import { db, getMeta, resetLocalData } from "@/lib/db/dexie";
import { remove, save } from "@/lib/db/repo";
import { startFresh } from "@/lib/db/seed";
import type { Category } from "@/lib/db/types";
import { setTheme, useData, useOnOpen, useTheme } from "@/lib/hooks";
import { isSupabaseConfigured, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const data = useData();
  const theme = useTheme();
  const [demo, setDemo] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    getMeta<boolean>("demo").then((d) => setDemo(!!d));
  }, []);


  async function exportCsv() {
    if (!data) return;
    const rows = [["date", "type", "amount_inr", "category", "account", "to_account", "method", "note"]];
    for (const t of [...data.transactions].reverse()) {
      rows.push([
        t.occurred_at,
        t.type,
        (t.amount / 100).toFixed(2),
        t.category_id ? data.catById.get(t.category_id)?.name ?? "" : "",
        data.accById.get(t.account_id)?.name ?? "",
        t.to_account_id ? data.accById.get(t.to_account_id)?.name ?? "" : "",
        t.payment_method,
        t.note,
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    download(`paisa-transactions-${format(new Date(), "yyyy-MM-dd")}.csv`, csv, "text/csv");
  }

  async function exportJson() {
    const d = db();
    const dump: Record<string, unknown> = {};
    for (const t of d.tables) if (t.name !== "outbox" && t.name !== "meta") dump[t.name] = await t.toArray();
    download(`paisa-backup-${format(new Date(), "yyyy-MM-dd")}.json`, JSON.stringify(dump, null, 2), "application/json");
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />

      <div className="space-y-4">
        <Card>
          <CardTitle>Appearance</CardTitle>
          <Segmented
            id="theme"
            value={theme}
            onChange={setTheme}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
          />
          <p className="mt-2 flex items-center gap-1.5 text-xs text-fg-subtle">
            {theme === "dark" ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />} Motion follows your system&apos;s reduce-motion setting.
          </p>
        </Card>

        <Card>
          <CardTitle>Sync &amp; account</CardTitle>
          <div className="flex items-center justify-between gap-3">
            <SyncPill />
            {isSupabaseConfigured && (
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  const pending = await db().outbox.count();
                  if (pending && !confirm(`${pending} change${pending === 1 ? " hasn't" : "s haven't"} synced yet and will be lost. Sign out anyway?`)) return;
                  await supabase()!.auth.signOut();
                  // Don't leave this account's finances in the browser for the next person.
                  await resetLocalData();
                  location.replace("/login");
                }}
              >
                <LogOut className="size-4" /> Sign out
              </Button>
            )}
          </div>
          {!isSupabaseConfigured && (
            <p className="mt-3 flex gap-2 text-sm text-fg-muted">
              <HardDrive className="mt-0.5 size-4 shrink-0" aria-hidden />
              Data lives in this browser for now. Cloud sync across your phone and laptop turns on once Supabase is connected.
            </p>
          )}
        </Card>

        <AutomationCard />

        <Card>
          <CardTitle
            action={
              <Button size="sm" variant="ghost" onClick={() => setCatOpen(true)}>
                <Plus className="size-4" /> Category
              </Button>
            }
          >
            Categories
          </CardTitle>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {data?.categories.map((c) => (
              <li key={c.id} className="group flex items-center gap-3 rounded-xl px-1 py-1.5">
                <IconTile name={c.icon} color={c.color} size="sm" />
                <span className="flex-1 truncate text-sm">{c.name}</span>
                <span className="text-xs text-fg-subtle">{c.kind}</span>
                <button
                  aria-label={`Delete ${c.name}`}
                  onClick={async () => {
                    await remove("categories", c.id);
                    toast(`Deleted ${c.name}`);
                  }}
                  className="grid size-9 cursor-pointer place-items-center rounded-lg text-fg-subtle opacity-100 hover:text-expense lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>Your data</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv}>
              <Download className="size-4" /> Export CSV
            </Button>
            <Button variant="outline" onClick={exportJson}>
              <Download className="size-4" /> Full backup (JSON)
            </Button>
          </div>
          <div className="mt-5 rounded-2xl border border-expense/30 p-4">
            <p className="font-medium">{demo ? "You're looking at demo data" : "Start over"}</p>
            <p className="mt-1 text-sm text-fg-muted">
              {demo
                ? "Clear the sample transactions and start tracking your own. Categories stay."
                : isSupabaseConfigured
                  ? "Wipe every transaction, budget, goal and account on all your synced devices. Categories stay."
                  : "Wipe every transaction, budget, goal and account on this device."}
            </p>
            {confirmReset ? (
              <div className="mt-3 flex gap-2">
                <Button
                  variant="danger"
                  onClick={async () => {
                    await startFresh();
                    setDemo(false);
                    setConfirmReset(false);
                    toast.success("Fresh start. Log your first expense.");
                  }}
                >
                  Yes, wipe it
                </Button>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="danger" className="mt-3" onClick={() => setConfirmReset(true)}>
                <RotateCcw className="size-4" /> {demo ? "Clear demo data" : "Reset everything"}
              </Button>
            )}
          </div>
        </Card>
      </div>

      <CategorySheet open={catOpen} onOpenChange={setCatOpen} count={data?.categories.length ?? 0} />
    </div>
  );
}

function CategorySheet({ open, onOpenChange, count }: { open: boolean; onOpenChange: (o: boolean) => void; count: number }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Category["kind"]>("expense");
  const [icon, setIcon] = useState("circle-dot");
  const [color, setColor] = useState(SWATCHES[0]);
  const [error, setError] = useState<string | null>(null);
  useOnOpen(open, () => {
    setName("");
    setError(null);
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="New category">
      <form
        className="space-y-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return setError("Give it a name");
          await save("categories", { name: name.trim(), kind, icon, color, sort: count });
          toast.success("Category added");
          onOpenChange(false);
        }}
      >
        <Field label="Name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Pets, Concerts…" />
        </Field>
        <Segmented id="cat-kind" value={kind} onChange={setKind} options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} />
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
          {ICON_NAMES.map((n) => (
            <button
              type="button"
              key={n}
              aria-label={`Icon ${n}`}
              aria-pressed={icon === n}
              onClick={() => setIcon(n)}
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
              onClick={() => setColor(c)}
              className={cn("size-8 cursor-pointer rounded-full ring-2 ring-offset-2 ring-offset-bg", color === c ? "ring-fg" : "ring-transparent")}
              style={{ background: c }}
            />
          ))}
        </div>
        {error && <p role="alert" className="text-sm text-expense">{error}</p>}
        <Button type="submit" size="lg" className="w-full">
          Add category
        </Button>
      </form>
    </Sheet>
  );
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
