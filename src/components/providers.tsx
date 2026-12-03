"use client";

import { ReactLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { Toaster, toast } from "sonner";
import { AddSheet } from "./add-sheet";
import { CommandPalette } from "./command-palette";
import { getMeta, resetLocalData, setMeta } from "@/lib/db/dexie";
import { ensureSeeded } from "@/lib/db/seed";
import { catchUpRecurring } from "@/lib/recurring";
import { syncEngine } from "@/lib/sync/engine";
import { useIsClient, useMediaQuery, useTheme } from "@/lib/hooks";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { setCurrentUser } from "@/lib/db/repo";
import { supabase } from "@/lib/supabase/client";
import { ui } from "@/lib/ui-store";

export function Providers({ children }: { children: ReactNode }) {
  // Lenis only for precise pointers (mouse/trackpad). Touch keeps native momentum scrolling.
  const finePointer = useMediaQuery("(pointer: fine)");
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  // Theme is applied before paint by the inline script in layout.tsx; mirror it for the toaster.
  const theme = useTheme();
  const isClient = useIsClient();

  useEffect(() => {
    (async () => {
      if (isSupabaseConfigured) {
        const { data } = await supabase()!.auth.getUser();
        if (!data.user) {
          location.replace("/login");
          return;
        }
        // A different account signed in on this browser: drop the previous account's rows.
        // Otherwise they'd be shown to the wrong person and their pushes would fail RLS forever.
        const owner = await getMeta<string>("owner");
        if (owner && owner !== data.user.id) {
          await resetLocalData();
          await setMeta("owner", data.user.id);
          location.reload();
          return;
        }
        await setMeta("owner", data.user.id);
        setCurrentUser(data.user.id);
        syncEngine.start();
      } else {
        await ensureSeeded();
      }
      const n = await catchUpRecurring();
      if (n > 0) toast(`Auto-logged ${n} recurring ${n === 1 ? "payment" : "payments"}`);
    })();

    // Home-screen shortcut: /?add=expense opens the add sheet straight away
    const add = new URLSearchParams(location.search).get("add");
    if (add === "expense" || add === "income") ui.openAdd(add);

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {finePointer && !reduce && <ReactLenis root options={{ lerp: 0.12, wheelMultiplier: 1, syncTouch: false }} />}
      {children}
      {/* Overlays depend on "today"; render them only on the client */}
      {isClient && <AddSheet />}
      {isClient && <CommandPalette />}
      <Toaster
        position="top-center"
        theme={theme}
        toastOptions={{
          className: "!rounded-2xl !border-border-strong !bg-card !text-fg",
        }}
      />
    </MotionConfig>
  );
}
