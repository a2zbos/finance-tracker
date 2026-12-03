import { schemas, type Transaction } from "@/lib/db/types";
import { formatINR } from "@/lib/money";
import { buildFromAlert, type IngestContext, type IngestSource } from "./build";
import { hashToken } from "./token";

/**
 * POST /api/ingest: a phone automation (SMS) or Gmail script (email) sends the alert text; the
 * transaction is added to the user's account and reaches their devices through sync.
 * Storage is injected so this is unit-testable without Supabase.
 */
export interface IngestStore {
  userForTokenHash(hash: string): Promise<string | null>;
  context(userId: string): Promise<Pick<IngestContext, "accounts" | "categories" | "recent">>;
  /** Insert unless a row with this id already exists (including deleted ones). True if inserted. */
  insertIfNew(row: Transaction): Promise<boolean>;
  touchToken(hash: string): Promise<void>;
}

const MAX_BODY = 16_000;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function readBody(req: Request): Promise<{ text: string; source: IngestSource; receivedAt?: string }> {
  const type = req.headers.get("content-type") ?? "";
  const pick = (o: Record<string, unknown>) =>
    [o.text, o.message, o.body, o.content, o.msg, o.sms].find((v): v is string => typeof v === "string") ?? "";
  if (type.includes("application/json")) {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b !== "object") return { text: "", source: "sms" };
    return {
      text: pick(b),
      source: b.source === "email" ? "email" : "sms",
      receivedAt: typeof b.received_at === "string" ? b.received_at : undefined,
    };
  }
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const f = Object.fromEntries((await req.formData()).entries());
    return { text: pick(f), source: f.source === "email" ? "email" : "sms" };
  }
  return { text: await req.text(), source: "sms" };
}

/** Trust a client-supplied arrival time only if it's within a week of now. */
function arrival(receivedAt: string | undefined, now: Date) {
  const t = receivedAt ? Date.parse(receivedAt) : NaN;
  return !Number.isNaN(t) && Math.abs(t - now.getTime()) < 7 * 86_400_000 ? new Date(t) : now;
}

export async function handleIngest(req: Request, store: IngestStore | null, now = new Date()): Promise<Response> {
  if (!store) return json({ error: "Cloud sync isn't configured on this server" }, 503);

  const auth = req.headers.get("authorization");
  const token = auth?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? new URL(req.url).searchParams.get("token");
  if (!token) return json({ error: "Missing token" }, 401);
  const hash = await hashToken(token);
  const userId = await store.userForTokenHash(hash);
  if (!userId) return json({ error: "Invalid or revoked token" }, 401);

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "Message too long" }, 413);
  const body = await readBody(req);
  const text = body.text.slice(0, MAX_BODY).trim();
  if (!text) return json({ error: "Send the alert as {\"text\": \"…\"} or a plain-text body" }, 400);

  await store.touchToken(hash);
  const ctx = await store.context(userId);
  const r = buildFromAlert(text, { ...ctx, userId, receivedAt: arrival(body.receivedAt, now), source: body.source });
  // 200 so automations don't retry or alert on messages that simply aren't transactions.
  if (!r.ok) return json({ status: "ignored", reason: r.reason });

  const stamp = now.toISOString();
  const row = schemas.transactions.parse({ ...r.draft, id: r.id, user_id: userId, created_at: stamp, updated_at: stamp, deleted_at: null });
  const inserted = await store.insertIfNew(row);
  return json({
    status: inserted ? "added" : "duplicate",
    summary: `${row.type === "income" ? "+" : ""}${formatINR(row.amount)} · ${row.note} → ${r.account.name}${r.matched ? "" : " (check account)"}`,
    matched: r.matched,
  });
}
