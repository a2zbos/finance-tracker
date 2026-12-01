"use client";

import { ArrowLeftRight, Pencil, Trash2 } from "lucide-react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { memo } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { IconTile } from "./icon";
import { Money } from "./ui";
import { remove, restore } from "@/lib/db/repo";
import type { Account, Category, Transaction } from "@/lib/db/types";
import { ui } from "@/lib/ui-store";
import { haptic } from "@/lib/utils";

const REVEAL = 140;

/** A transaction row. Tap to edit; swipe left to delete (with undo). */
export const TxnRow = memo(function TxnRow({
  t,
  category,
  account,
  toAccount,
  swipe = true,
}: {
  t: Transaction;
  category?: Category;
  account?: Account;
  toAccount?: Account;
  swipe?: boolean;
}) {
  const x = useMotionValue(0);
  const bg = useTransform(x, [-REVEAL, -40, 0], [1, 0.4, 0]);

  const title = t.type === "transfer" ? `${account?.name ?? "?"} → ${toAccount?.name ?? "?"}` : t.note || category?.name || "Untitled";
  const sub =
    t.type === "transfer"
      ? t.note || "Transfer"
      : [t.note ? category?.name : null, account?.name, format(new Date(t.occurred_at), "h:mm a")].filter(Boolean).join(" · ");

  async function del() {
    haptic(20);
    await remove("transactions", t.id);
    toast("Transaction deleted", { action: { label: "Undo", onClick: () => restore("transactions", t.id) } });
  }

  const body = (
    <button
      onClick={() => ui.openEdit(t)}
      className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-card-hover"
    >
      {t.type === "transfer" ? (
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-info/15 text-info">
          <ArrowLeftRight className="size-5" />
        </span>
      ) : (
        <IconTile name={category?.icon ?? "circle-dot"} color={category?.color ?? "#64748b"} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-xs text-fg-muted">{sub}</span>
      </span>
      <Money
        value={t.amount}
        sign={t.type === "income" ? "income" : t.type === "expense" ? "expense" : "none"}
        className="shrink-0 font-medium"
      />
      <Pencil aria-hidden className="hidden size-4 text-fg-subtle lg:block" />
    </button>
  );

  if (!swipe) return body;

  return (
    <div className="relative overflow-hidden">
      <motion.button
        aria-label={`Delete ${title}`}
        onClick={del}
        style={{ opacity: bg }}
        className="absolute inset-y-0 right-0 flex w-full cursor-pointer items-center justify-end gap-2 bg-expense/90 pr-6 text-sm font-semibold text-white"
      >
        <Trash2 className="size-5" /> Delete
      </motion.button>
      <motion.div
        className="relative bg-card"
        style={{ x, touchAction: "pan-y" }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -REVEAL * 1.6, right: 0 }}
        dragElastic={{ left: 0.2, right: 0 }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -REVEAL * 1.3 || info.velocity.x < -900) {
            animate(x, -600, { duration: 0.18 }).then(del);
          } else if (info.offset.x < -REVEAL / 2) {
            animate(x, -REVEAL, { type: "spring", stiffness: 500, damping: 40 });
          } else {
            animate(x, 0, { type: "spring", stiffness: 500, damping: 40 });
          }
        }}
      >
        {body}
      </motion.div>
    </div>
  );
});
