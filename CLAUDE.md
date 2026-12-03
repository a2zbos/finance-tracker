# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

Paisa is a mobile-first, offline-first personal finance tracker (INR, single user) built on Next.js 16 (App Router), React 19, Tailwind v4, Dexie (IndexedDB) and optional Supabase sync. This Next.js version differs from older ones, so read `node_modules/next/dist/docs/` before using Next APIs. `next.config.ts` turns on `cacheComponents` and `partialPrefetching`.

## Commands

```bash
npm run dev          # http://localhost:3000
npm run build
npm run lint         # eslint
npm run typecheck    # tsc --noEmit
npm test             # vitest (tests/**/*.test.ts, node env + fake-indexeddb)
npx vitest run tests/money.test.ts       # single file
npx vitest run -t "rejects invalid rows" # single test by name
npm run test:e2e     # playwright, mobile (Pixel 7) + desktop projects
npx playwright test --project=mobile
```

E2E runs against `npm run start -p 3100`, so **run `npm run build` first**. It reuses a server that is already running on port 3100. Set `SHOTS_DIR=<dir>` to save screenshots from `e2e/app.spec.ts`.

## Runtime modes

- **Local mode** (default): runs when `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are unset. `supabase()` returns `null`, `ensureSeeded()` loads demo data, and the user id is `"local"`.
- **Supabase mode**: `Providers` (`src/components/providers.tsx`) sends signed-out users to `/login`, calls `setCurrentUser`, and starts the sync engine. The first sync (`initialPush`) assigns every local row to the user and queues it.

`Providers` also runs `catchUpRecurring()` on boot, which auto-logs recurring bills that have come due, and handles the `/?add=expense|income` shortcut.

## Data architecture

This is the core idea, and it spans several files:

1. **Schemas**: `src/lib/db/types.ts` holds a zod schema per table, all extending `baseRow` (`id, user_id, created_at, updated_at, deleted_at`). `schemas` maps table name to schema, and its **key order is the FK order** (parents first). The sync engine pushes tables in that order.
2. **Local DB**: `src/lib/db/dexie.ts` defines the Dexie tables, plus `outbox` (pending sync) and `meta` (sync cursors, flags). `db()` is a lazy singleton. Tests swap it out with `setDb(new PaisaDB("test-<uuid>"))`.
3. **Writes**: every write goes through `src/lib/db/repo.ts`: `save` (zod-validates, stamps base columns, puts the row and adds an outbox entry in one transaction), `remove` (a **soft delete** that sets `deleted_at`), and `restore` (undo). Don't write to Dexie tables directly from UI code. Seed/demo data is written without outbox entries on purpose.
4. **Reads**: `useData()` in `src/lib/hooks.ts` is one Dexie live query over every table. It filters with `alive()`, drops archived accounts and goals, and builds the `catById` / `accById` maps. Pages read from it rather than querying Dexie themselves.
5. **Sync**: `src/lib/sync/engine.ts` (`syncEngine`). Local writes trigger push (outbox upserts in batches of 500), then pull (per-table `updated_at > cursor` with a 10s overlap; cursor stored in `meta` as `pulled_at:<table>`). Supabase Realtime triggers a pull. Conflicts resolve as last-write-wins (`shouldApply`). Failed syncs retry with exponential backoff, capped at 60s.
6. **Server**: `supabase/migrations/` (run in order; `0001_init.sql` is the base, later files alter it) mirrors the tables, with RLS ("own rows"), the realtime publication, a derived `account_balances` view (balances are never stored), and a `pg_cron` job, `materialize_recurring`.

**Adding or changing a table means touching every layer**: the zod schema and its position in `schemas`, the Dexie stores (bump `this.version(n)`; don't edit version 1 in place), `AppData`/`useData`, and a new SQL migration that adds the table, RLS policy and realtime publication.

## Bank alert ingestion (SMS / email → transaction)

`src/lib/ingest/`: `parse.ts` (pure regex parser for Indian bank/card/UPI alerts) → `build.ts` (matches the account by `accounts.last4`, guesses the category, IST times, deterministic dedupe id) → one of three entry points:

- `local.ts` `ingestLocally()`: browser, writes via `repo.save`. Used by the PWA share target (`/share?text=…`, declared in `manifest.ts`) and the add sheet's "Paste bank SMS".
- `server.ts` `handleIngest()`: `POST /api/ingest` (`src/app/api/ingest/route.ts`), authenticated by `ingest_tokens` (only SHA-256 hashes stored), writing with the server-only `supabaseAdmin()` (`SUPABASE_SECRET_KEY`). Storage is injected, so tests use a fake store.

When an alert format isn't recognised, add it to `tests/ingest-parse.test.ts` first. Setup for phones and Gmail is in `docs/automation.md`.

## Domain conventions

- **Money is integer paise** (`Paise` in `src/lib/money.ts`). Never store floats. Use `rupees()`, `parseRupees()`, and `formatINR` / `formatCompactINR` / `formatPlain`.
- Dates: `occurred_at` is an ISO timestamp; `next_due` and `target_date` are `yyyy-MM-dd`; snapshot `month` is `yyyy-MM`. The helpers live in `src/lib/dates.ts` (date-fns).
- Pure finance logic lives in `src/lib/finance.ts`: balances, net worth, budget status, recurring materialization, goal projections and similar. Functions take an injectable `today` / `d` so they can be tested. Keep that logic there, unit-test it in `tests/`, and keep it out of components.
- Transfers require `to_account_id` to differ from `account_id` (enforced by a zod refine). Goal contributions can be negative (withdrawals).

## UI structure

- `src/app/(app)/` holds the tabbed app: home, activity, plan, wealth and settings, all wrapped in `Providers` and `AppShell`. `src/app/login` sits outside that group.
- Per-item pages use a query param on a static route (`/accounts?id=…`), not `[id]` segments, so the service worker can serve them offline (`ignoreSearch` fallback in `public/sw.js`). Read params with `useSearchParams` inside `<Suspense>`.
- Global overlays (the `AddSheet` add/edit transaction sheet, a vaul drawer; the `CommandPalette` ⌘K, cmdk) are opened through the small external store in `src/lib/ui-store.ts` (`ui.openAdd`, `ui.openEdit`, `ui.setPalette`). They render client-only.
- Theme is dark-first. An inline script in `src/app/layout.tsx` sets it before paint, and `useTheme` / `setTheme` mirror it. Lenis runs only on fine pointers without reduced motion. `MotionConfig reducedMotion="user"` is global.
- PWA: `src/app/manifest.ts`, and `public/sw.js`, which is registered in production only.
- `@/*` → `src/*`.
