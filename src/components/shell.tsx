"use client";

import { ArrowLeftRight, Cloud, CloudOff, Home, LineChart, Loader2, Plus, Settings, Target, Search, HardDrive } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { useSyncState } from "@/lib/hooks";
import { ui } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/activity", label: "Activity", icon: ArrowLeftRight },
  { href: "/plan", label: "Plan", icon: Target },
  { href: "/wealth", label: "Wealth", icon: LineChart },
] as const;

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border px-4 py-6 lg:flex">
        <Link href="/" className="mb-8 flex items-center gap-2 px-2">
          <span className="grid size-8 place-items-center rounded-xl bg-accent font-bold text-accent-fg">₹</span>
          <span className="text-lg font-semibold tracking-tight">Paisa</span>
        </Link>
        <button
          onClick={() => ui.openAdd()}
          className="mb-4 flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-transform active:scale-[0.98]"
        >
          <Plus className="size-4" /> New transaction
          <kbd className="ml-auto rounded-md bg-black/15 px-1.5 text-xs">N</kbd>
        </button>
        <button
          onClick={() => ui.setPalette(true)}
          className="mb-6 flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-sm text-fg-muted hover:text-fg"
        >
          <Search className="size-4" /> Search
          <kbd className="ml-auto rounded-md bg-card-hover px-1.5 text-xs">⌘K</kbd>
        </button>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {[...NAV, { href: "/settings", label: "Settings", icon: Settings }].map((n) => {
            const active = isActive(path, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                  active ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="side-active"
                    className="absolute inset-0 rounded-xl bg-card ring-1 ring-border"
                    transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  />
                )}
                <n.icon className="relative size-[18px]" />
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto px-2">
          <SyncPill />
        </div>
      </aside>

      <div className="min-w-0">
        {/* Mobile top bar */}
        <header className="glass sticky top-0 z-30 flex items-center justify-between border-b border-border px-4 pt-[var(--safe-top)] lg:hidden">
          <Link href="/" className="flex h-14 items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-accent text-sm font-bold text-accent-fg">₹</span>
            <span className="font-semibold tracking-tight">Paisa</span>
          </Link>
          <div className="flex items-center gap-1">
            <SyncPill compact />
            <button
              aria-label="Search"
              onClick={() => ui.setPalette(true)}
              className="grid size-11 cursor-pointer place-items-center rounded-xl text-fg-muted"
            >
              <Search className="size-5" />
            </button>
            <Link href="/settings" aria-label="Settings" className="grid size-11 place-items-center rounded-xl text-fg-muted">
              <Settings className="size-5" />
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-32 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16">{children}</main>
      </div>

      {/* Mobile bottom nav */}
      <nav aria-label="Main" className="glass fixed inset-x-0 bottom-0 z-40 border-t border-border pb-safe lg:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pt-1.5">
          {NAV.slice(0, 2).map((n) => (
            <NavItem key={n.href} {...n} active={isActive(path, n.href)} />
          ))}
          <li className="grid place-items-center">
            <motion.button
              whileTap={{ scale: 0.9 }}
              transition={{ type: "spring", stiffness: 600, damping: 25 }}
              onClick={() => ui.openAdd()}
              aria-label="Add transaction"
              className="-mt-6 grid size-14 cursor-pointer place-items-center rounded-2xl bg-accent text-accent-fg shadow-[0_8px_24px_-6px_var(--accent)]"
            >
              <Plus className="size-7" strokeWidth={2.5} />
            </motion.button>
          </li>
          {NAV.slice(2).map((n) => (
            <NavItem key={n.href} {...n} active={isActive(path, n.href)} />
          ))}
        </ul>
      </nav>
    </div>
  );
}

function NavItem({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof Home; active: boolean }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-fg" : "text-fg-subtle")}
      >
        {active && (
          <motion.span
            layoutId="bottom-active"
            className="absolute top-0 h-0.5 w-8 rounded-full bg-accent"
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
          />
        )}
        <Icon className="size-[22px]" strokeWidth={active ? 2.4 : 2} />
        {label}
      </Link>
    </li>
  );
}

export function SyncPill({ compact }: { compact?: boolean }) {
  const s = useSyncState();
  const map = {
    local: { icon: HardDrive, text: "On this device", cls: "text-fg-muted" },
    offline: { icon: CloudOff, text: "Offline", cls: "text-warn" },
    syncing: { icon: Loader2, text: "Syncing", cls: "text-info" },
    synced: { icon: Cloud, text: "Synced", cls: "text-income" },
    error: { icon: CloudOff, text: "Sync issue", cls: "text-expense" },
  } as const;
  const m = map[s.status];
  const pending = "pending" in s && s.pending > 0 ? ` · ${s.pending}` : "";
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs font-medium", m.cls)}
      title={s.status === "error" ? s.message : undefined}
      role="status"
    >
      <m.icon className={cn("size-4", s.status === "syncing" && "animate-spin")} />
      <span className={cn(compact && "sr-only")}>
        {m.text}
        {pending}
      </span>
    </span>
  );
}
