"use client";

import { Fingerprint, Mail } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, inputCls } from "@/components/ui";
import { isSupabaseConfigured, supabase } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const sb = supabase();
    if (!sb) return;
    // Magic-link redirect lands here; once a session exists, go home.
    sb.auth.getSession().then(({ data }) => data.session && location.replace("/"));
    const { data: sub } = sb.auth.onAuthStateChange((_, session) => session && location.replace("/"));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    setState("sending");
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/login` } });
    if (error) {
      setState("error");
      setMsg(error.message);
    } else setState("sent");
  }

  async function withPasskey() {
    const sb = supabase();
    if (!sb) return;
    // Passkey sign-in works only if the connected Supabase project and SDK support it.
    const fn = (sb.auth as unknown as { signInWithPasskey?: () => Promise<{ error: { message: string } | null }> }).signInWithPasskey;
    if (typeof fn !== "function") {
      setState("error");
      setMsg("Passkeys aren't enabled on the server yet. Use the email link.");
      return;
    }
    const { error } = await fn.call(sb.auth);
    if (error) {
      setState("error");
      setMsg(error.message);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <span className="grid size-10 place-items-center rounded-2xl bg-accent text-lg font-bold text-accent-fg">₹</span>
          <span className="text-2xl font-semibold tracking-tight">Paisa</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Know where it all goes.</h1>
        <p className="mt-2 text-fg-muted">Sign in once on your phone and laptop. Everything stays in sync.</p>

        {!isSupabaseConfigured ? (
          <div className="mt-8 rounded-2xl border border-border bg-card p-4 text-sm text-fg-muted">
            Cloud sign-in isn&apos;t connected yet. The app works fully on this device in the meantime.
            <Link href="/" className="mt-3 block font-medium text-accent">
              Open Paisa →
            </Link>
          </div>
        ) : state === "sent" ? (
          <div role="status" className="mt-8 rounded-2xl border border-accent/30 bg-accent/10 p-4">
            <p className="font-medium">Check your inbox</p>
            <p className="mt-1 text-sm text-fg-muted">We sent a sign-in link to {email}. Open it on this device.</p>
          </div>
        ) : (
          <form onSubmit={sendLink} className="mt-8 space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-fg-muted">Email</span>
              <input
                type="email"
                required
                autoComplete="email webauthn"
                className={inputCls}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <Button type="submit" size="lg" className="w-full" disabled={state === "sending"}>
              <Mail className="size-4" /> {state === "sending" ? "Sending…" : "Email me a sign-in link"}
            </Button>
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={withPasskey}>
              <Fingerprint className="size-4" /> Use passkey
            </Button>
            {state === "error" && (
              <p role="alert" className="text-sm text-expense">
                {msg}
              </p>
            )}
          </form>
        )}
      </div>
    </main>
  );
}
