import type { Account, Category, Transaction } from "@/lib/db/types";
import { handleIngest, type IngestStore } from "@/lib/ingest/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Webhook for bank SMS / email alerts. See docs/automation.md for phone and Gmail setup. */
export async function POST(req: Request) {
  const sb = supabaseAdmin();
  const store: IngestStore | null = sb && {
    async userForTokenHash(hash) {
      const { data } = await sb.from("ingest_tokens").select("user_id").eq("token_hash", hash).maybeSingle();
      return (data?.user_id as string | undefined) ?? null;
    },
    async touchToken(hash) {
      await sb.from("ingest_tokens").update({ last_used_at: new Date().toISOString() }).eq("token_hash", hash);
    },
    async context(userId) {
      const [accounts, categories, recent] = await Promise.all([
        sb.from("accounts").select("*").eq("user_id", userId).is("deleted_at", null).eq("archived", false),
        sb.from("categories").select("*").eq("user_id", userId).is("deleted_at", null),
        sb
          .from("transactions")
          .select("type, note, category_id, tags")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .order("occurred_at", { ascending: false })
          .limit(500),
      ]);
      for (const r of [accounts, categories, recent]) if (r.error) throw new Error(r.error.message);
      return {
        accounts: (accounts.data ?? []) as Account[],
        categories: (categories.data ?? []) as Category[],
        recent: (recent.data ?? []) as Pick<Transaction, "type" | "note" | "category_id" | "tags">[],
      };
    },
    async insertIfNew(row) {
      const { data, error } = await sb.from("transactions").upsert(row, { onConflict: "id", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },
  };
  try {
    return await handleIngest(req, store);
  } catch (e) {
    console.error("ingest failed", e);
    return Response.json({ error: "Could not save the transaction" }, { status: 500 });
  }
}
