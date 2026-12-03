"use client";

import { Check, Copy, KeyRound, Share2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { Button, Card, CardTitle, Field, Segmented, inputCls } from "./ui";
import { hashToken, newToken } from "@/lib/ingest/token";
import { useData } from "@/lib/hooks";
import { isSupabaseConfigured, supabase } from "@/lib/supabase/client";

type TokenRow = { token_hash: string; label: string; created_at: string; last_used_at: string | null };
type Guide = "android" | "iphone" | "gmail";

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input readOnly className={`${inputCls} num text-sm`} value={value} onFocus={(e) => e.target.select()} />
        <Button
          type="button"
          variant="outline"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
      </div>
    </Field>
  );
}

function SetupGuide({ token }: { token: string }) {
  const [guide, setGuide] = useState<Guide>("android");
  return (
    <div className="mt-4 space-y-3">
      <Segmented
        id="automation-guide"
        value={guide}
        onChange={setGuide}
        options={[
          { value: "android", label: "Android SMS" },
          { value: "iphone", label: "iPhone" },
          { value: "gmail", label: "Gmail" },
        ]}
      />
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-fg-muted">
        {guide === "android" && (
          <>
            <li>Install an SMS forwarding app that can call a webhook (e.g. “SMS to URL Forwarder”, MacroDroid, or Tasker).</li>
            <li>Add a rule for messages from your bank senders (they usually contain “HDFCBK”, “SBIINB”, “ICICIB”…).</li>
            <li>
              Action: <b>POST</b> to the URL above with header <code>Authorization: Bearer &lt;token&gt;</code> and JSON body{" "}
              <code>{`{"text": "<sms body>"}`}</code>.
            </li>
            <li>Turn off battery optimisation for that app so it runs in the background.</li>
          </>
        )}
        {guide === "iphone" && (
          <>
            <li>Shortcuts app → Automation → New → <b>Message</b>. Sender: your bank. Set it to <b>Run Immediately</b>.</li>
            <li>
              Add <b>Get Contents of URL</b>: the URL above, method POST, header <code>Authorization</code> = <code>Bearer &lt;token&gt;</code>,
              JSON body with key <code>text</code> = <i>Shortcut Input → Content</i>.
            </li>
            <li>Make one automation per bank sender.</li>
          </>
        )}
        {guide === "gmail" && (
          <>
            <li>In Gmail, make a filter for your bank’s alert address that applies the label <code>paisa</code>.</li>
            <li>
              Open <b>script.google.com</b>, create a project and paste the script from <code>docs/automation.md</code>, with your URL and
              token.
            </li>
            <li>Run it once to allow access, then add a time-driven trigger that runs it every 5 minutes.</li>
          </>
        )}
      </ol>
      <p className="text-xs text-fg-subtle">
        Token starts with <span className="num">{token.slice(0, 8)}…</span> Keep it private: anyone with it can add transactions to your account.
      </p>
    </div>
  );
}

async function fetchTokens(): Promise<TokenRow[]> {
  const sb = supabase();
  if (!sb) return [];
  const { data, error } = await sb.from("ingest_tokens").select("token_hash, label, created_at, last_used_at").order("created_at");
  if (error) toast.error(`Couldn't load automation links: ${error.message}`);
  return (data as TokenRow[] | null) ?? [];
}

/** Settings card: how bank alerts get into Paisa, and the tokens for automatic forwarding. */
export function AutomationCard() {
  const data = useData();
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);
  const [label, setLabel] = useState("My phone");
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = typeof window === "undefined" ? "/api/ingest" : `${window.location.origin}/api/ingest`;

  const load = useCallback(() => fetchTokens().then(setTokens), []);
  useEffect(() => {
    fetchTokens().then(setTokens);
  }, []);

  const unmatched = (data?.accounts ?? []).filter((a) => a.kind !== "cash" && a.last4.length === 0);

  async function create() {
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    const token = newToken();
    const { error } = await sb.from("ingest_tokens").insert({ token_hash: await hashToken(token), label: label.trim() || "Automation" });
    setBusy(false);
    if (error) return toast.error(`Couldn't create the link: ${error.message}`);
    setFresh(token);
    load();
  }

  async function revoke(t: TokenRow) {
    const sb = supabase();
    if (!sb) return;
    const { error } = await sb.from("ingest_tokens").delete().eq("token_hash", t.token_hash);
    if (error) return toast.error(error.message);
    toast(`Revoked “${t.label}”`);
    load();
  }

  return (
    <Card>
      <CardTitle>Auto-add from bank SMS &amp; email</CardTitle>
      <p className="flex gap-2 text-sm text-fg-muted">
        <Share2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          On Android with Paisa installed, long-press a bank SMS → <b>Share</b> → <b>Paisa</b>. It’s logged to the right account straight away. On any
          device, <b>Paste bank SMS</b> in the add sheet fills the form for you.
        </span>
      </p>
      {unmatched.length > 0 && (
        <p className="mt-2 text-sm text-warn">
          Add the last digits of {unmatched.map((a) => a.name).join(", ")} (Wealth → account → Edit) so alerts land in the right account.
        </p>
      )}

      {!isSupabaseConfigured ? (
        <p className="mt-3 text-sm text-fg-muted">
          Fully automatic forwarding (no tapping) needs cloud sync: your phone posts each alert to Paisa’s server, which adds it to your account. It turns on
          once Supabase is connected.
        </p>
      ) : (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-sm font-medium">Fully automatic</p>
          <p className="mt-0.5 text-sm text-fg-muted">Create a private link, then point a phone automation or a Gmail script at it.</p>

          {tokens && tokens.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
              {tokens.map((t) => (
                <li key={t.token_hash} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <KeyRound className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.label}</span>
                    <span className="block text-xs text-fg-subtle">
                      {t.last_used_at ? `Last alert ${format(parseISO(t.last_used_at), "d MMM, h:mm a")}` : "Not used yet"}
                    </span>
                  </span>
                  <Button variant="ghost" size="sm" aria-label={`Revoke ${t.label}`} onClick={() => revoke(t)}>
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {fresh ? (
            <div className="mt-4 space-y-3 rounded-xl border border-accent/40 p-3">
              <p className="text-sm font-medium">Copy the token now. It won’t be shown again.</p>
              <CopyField label="Webhook URL" value={url} />
              <CopyField label="Token" value={fresh} />
              <SetupGuide token={fresh} />
              <Button variant="ghost" size="sm" onClick={() => setFresh(null)}>
                Done
              </Button>
            </div>
          ) : (
            <div className="mt-3 flex gap-2">
              <input className={inputCls} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} aria-label="Link name" />
              <Button onClick={create} disabled={busy}>
                Create link
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
