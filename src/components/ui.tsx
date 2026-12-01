"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { Drawer } from "vaul";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { formatCompactINR, formatINR, type Paise } from "@/lib/money";
import { cn } from "@/lib/utils";

/* ---------------- Card ---------------- */
export function Card({ className, ...p }: ComponentProps<"section">) {
  return <section className={cn("rounded-card border border-border bg-card p-4 sm:p-5", className)} {...p} />;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-sm font-medium text-fg-muted">{children}</h2>
      {action}
    </div>
  );
}

/* ---------------- Button ---------------- */
type BtnProps = ComponentProps<"button"> & { variant?: "primary" | "ghost" | "outline" | "danger"; size?: "sm" | "md" | "lg" };
export function Button({ variant = "primary", size = "md", className, ...p }: BtnProps) {
  return (
    <button
      className={cn(
        "inline-flex cursor-pointer select-none items-center justify-center gap-2 rounded-xl font-medium transition-[transform,background-color,opacity] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
        size === "sm" && "h-9 px-3 text-sm",
        size === "md" && "h-11 px-4 text-sm",
        size === "lg" && "h-14 px-6 text-base",
        variant === "primary" && "bg-accent text-accent-fg hover:opacity-90",
        variant === "ghost" && "text-fg-muted hover:bg-card-hover hover:text-fg",
        variant === "outline" && "border border-border-strong text-fg hover:bg-card-hover",
        variant === "danger" && "bg-expense/15 text-expense hover:bg-expense/25",
        className,
      )}
      {...p}
    />
  );
}

/* ---------------- Money ---------------- */
export function Money({
  value,
  sign,
  compact,
  className,
}: {
  value: Paise;
  sign?: "auto" | "expense" | "income" | "none";
  compact?: boolean;
  className?: string;
}) {
  const text = compact ? formatCompactINR(Math.abs(value)) : formatINR(Math.abs(value));
  const neg = sign === "expense" || (sign === "auto" && value < 0);
  const pos = sign === "income" || (sign === "auto" && value > 0);
  return (
    <span className={cn("num", sign === "income" && "text-income", className)}>
      {neg ? "−" : pos && sign !== "auto" ? "+" : ""}
      {text}
    </span>
  );
}

/** Animated count-up for hero numbers. Tabular figures keep width stable (no CLS). */
export function CountUp({ value, className }: { value: Paise; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => (v < 0 ? "−" : "") + formatINR(Math.abs(Math.round(v)), { decimals: false }));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, reduce, mv]);
  return <motion.span className={cn("num", className)}>{text}</motion.span>;
}

/* ---------------- Progress ---------------- */
export function Progress({ value, color, className, label }: { value: number; color?: string; className?: string; label: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-border", className)}
    >
      <motion.div
        className="h-full origin-left rounded-full"
        style={{ background: color ?? "var(--accent)" }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: pct }}
        transition={{ type: "spring", stiffness: 140, damping: 24 }}
      />
    </div>
  );
}

export function Ring({
  value,
  size = 132,
  stroke = 12,
  color = "var(--accent)",
  children,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
  label: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ type: "spring", stiffness: 60, damping: 18 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/* ---------------- Segmented control ---------------- */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  id,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  id: string;
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("flex rounded-xl bg-bg-elevated p-1 ring-1 ring-border", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative h-9 flex-1 cursor-pointer rounded-lg px-3 text-sm font-medium transition-colors",
              active ? "text-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-lg bg-card-hover ring-1 ring-border-strong"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Sheet (bottom drawer on mobile, centered on desktop) ---------------- */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Drawer.Content
          data-lenis-prevent
          className="glass fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-lg flex-col rounded-t-[28px] border border-border-strong outline-none lg:bottom-6 lg:rounded-[28px]"
        >
          <div aria-hidden className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border-strong" />
          <div className="px-5 pt-3">
            <Drawer.Title className="text-lg font-semibold">{title}</Drawer.Title>
            {description ? (
              <Drawer.Description className="text-sm text-fg-muted">{description}</Drawer.Description>
            ) : (
              <Drawer.Description className="sr-only">{title}</Drawer.Description>
            )}
          </div>
          <div className="overflow-y-auto px-5 pt-4 pb-safe">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/* ---------------- Misc ---------------- */
export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-card-hover text-fg-muted">{icon}</div>
      <p className="font-medium">{title}</p>
      <p className="max-w-xs text-sm text-fg-muted">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-card bg-card", className)} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-fg-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-fg-subtle">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "h-11 w-full rounded-xl border border-border bg-bg-elevated px-3 text-base text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
