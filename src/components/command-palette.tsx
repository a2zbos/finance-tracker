"use client";

import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IconTile } from "./icon";
import { Money } from "./ui";
import { useData } from "@/lib/hooks";
import { ui, useUI } from "@/lib/ui-store";
import { dayLabel } from "@/lib/dates";

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const addOpen = useUI((s) => s.addOpen);
  const router = useRouter();
  const data = useData();
  const [q, setQ] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.setPalette(true);
      } else if (!typing && !addOpen && !e.metaKey && !e.ctrlKey) {
        if (e.key === "n" || e.key === "N") {
          e.preventDefault();
          ui.openAdd();
        } else if (e.key === "/") {
          e.preventDefault();
          ui.setPalette(true);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addOpen]);

  const go = (href: string) => {
    ui.setPalette(false);
    router.push(href);
  };

  const matches =
    q.trim().length > 1 && data
      ? data.transactions
          .filter((t) => {
            const s = q.toLowerCase();
            const cat = t.category_id ? data.catById.get(t.category_id)?.name ?? "" : "";
            return t.note.toLowerCase().includes(s) || cat.toLowerCase().includes(s);
          })
          .slice(0, 8)
      : [];

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { ui.setPalette(o); if (!o) setQ(""); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          data-lenis-prevent
          className="glass fixed top-[12dvh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-2xl border border-border-strong"
        >
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Dialog.Description className="sr-only">Jump to a page, add a transaction, or search notes</Dialog.Description>
          <Command shouldFilter={!matches.length} label="Command menu" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-fg-subtle">
            <Command.Input
              value={q}
              onValueChange={setQ}
              autoFocus
              placeholder="Search transactions or jump to…"
              className="h-14 w-full border-b border-border bg-transparent px-4 text-base outline-none placeholder:text-fg-subtle"
            />
            <Command.List className="max-h-[50dvh] overflow-y-auto p-2">
              <Command.Empty className="p-6 text-center text-sm text-fg-muted">Nothing found.</Command.Empty>
              {matches.length > 0 && (
                <Command.Group heading="Transactions">
                  {matches.map((t) => {
                    const c = t.category_id ? data?.catById.get(t.category_id) : undefined;
                    return (
                      <Command.Item
                        key={t.id}
                        value={t.id}
                        onSelect={() => {
                          ui.setPalette(false);
                          ui.openEdit(t);
                        }}
                        className={itemCls}
                      >
                        <IconTile name={c?.icon ?? "repeat"} color={c?.color ?? "#94a3b8"} size="sm" />
                        <span className="min-w-0 flex-1 truncate">
                          {t.note || c?.name}
                          <span className="ml-2 text-xs text-fg-subtle">{dayLabel(t.occurred_at)}</span>
                        </span>
                        <Money value={t.amount} sign={t.type === "income" ? "income" : "none"} className="text-sm" />
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              )}
              <Command.Group heading="Actions">
                <Command.Item className={itemCls} onSelect={() => { ui.setPalette(false); ui.openAdd("expense"); }}>Add expense</Command.Item>
                <Command.Item className={itemCls} onSelect={() => { ui.setPalette(false); ui.openAdd("income"); }}>Add income</Command.Item>
                <Command.Item className={itemCls} onSelect={() => { ui.setPalette(false); ui.openAdd("transfer"); }}>Transfer between accounts</Command.Item>
              </Command.Group>
              <Command.Group heading="Go to">
                {[
                  ["Home", "/"],
                  ["Activity", "/activity"],
                  ["Budgets", "/plan"],
                  ["Goals", "/plan?tab=goals"],
                  ["Subscriptions & bills", "/plan?tab=bills"],
                  ["Wealth & net worth", "/wealth"],
                  ["Review auto-added", "/review"],
                  ["Settings", "/settings"],
                ].map(([l, h]) => (
                  <Command.Item key={h} className={itemCls} onSelect={() => go(h)}>
                    {l}
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const itemCls =
  "flex h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm data-[selected=true]:bg-card-hover data-[selected=true]:text-fg";
