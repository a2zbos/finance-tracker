"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui";
import { restore, remove } from "@/lib/db/repo";
import { ingestLocally } from "@/lib/ingest/local";
import { formatINR } from "@/lib/money";
import { ui } from "@/lib/ui-store";

/** Share target: a bank SMS shared to the installed app lands here and is logged straight away. */
export default function SharePage() {
  return (
    <Suspense fallback={<Reading />}>
      <Share />
    </Suspense>
  );
}

function Reading() {
  return (
    <div className="space-y-3" aria-busy="true">
      <p className="text-sm text-fg-muted">Reading the message…</p>
      <Skeleton className="h-24" />
    </div>
  );
}

function Share() {
  const params = useSearchParams();
  const router = useRouter();
  const done = useRef(false);
  const text = [params.get("text"), params.get("title")].filter(Boolean).join(" ").trim();

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    (async () => {
      router.replace("/");
      if (!text) {
        toast.error("Nothing to read. Share the bank SMS text itself.");
        return;
      }
      const r = await ingestLocally(text, "share");
      if (!r.ok) {
        toast.error(`Couldn't log that: ${r.reason}.`, { action: { label: "Add manually", onClick: () => ui.openAdd("expense") } });
        return;
      }
      const t = r.saved;
      const where = r.matched ? r.account.name : `${r.account.name} (check account)`;
      if (r.status === "duplicate") {
        toast(`Already logged: ${formatINR(t.amount)} · ${t.note}`, { action: { label: "Edit", onClick: () => ui.openEdit(t) } });
        return;
      }
      toast.success(`Logged ${formatINR(t.amount)} · ${t.note} → ${where}`, {
        action: { label: "Edit", onClick: () => ui.openEdit(t) },
        cancel: {
          label: "Undo",
          onClick: async () => {
            await remove("transactions", t.id);
            toast("Removed", { action: { label: "Redo", onClick: () => restore("transactions", t.id) } });
          },
        },
        duration: 8000,
      });
    })();
  }, [text, router]);

  return <Reading />;
}
