# Paisa: personal finance tracker

A mobile-first, offline-first personal finance tracker (INR). It's built to be used on a phone and a laptop at the same time.

- **Track** expenses, income and transfers. The add sheet starts on a number pad, so logging takes about three taps.
- **Plan** monthly budgets per category (alerts at 80% and 100%), savings goals with projections, and subscriptions and bills that log themselves when due.
- **Wealth** covers accounts (bank, cash, UPI wallet, credit card, loan), each with its own page of balance history and transactions, plus investments (MF/SIP, stocks, EPF/PPF, crypto…) and net worth over time.
- **Auto-add** from bank SMS and email alerts: share an SMS to the app, paste it, or forward alerts automatically to a webhook. Each alert lands in the matching account. See [docs/automation.md](docs/automation.md).
- **Feel**: dark-first design, smooth scrolling (Lenis on desktop, native momentum on touch), spring animations, swipe-to-delete with undo, ⌘K palette, installable PWA. Reduced-motion is respected.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Motion · Lenis · vaul · cmdk · Recharts · Dexie (IndexedDB) · Supabase (Postgres, Auth, Realtime) · Vitest · Playwright

## Architecture

- **All reads come from IndexedDB**, so the UI is instant and works offline.
- **Writes** go to IndexedDB plus an outbox. When Supabase is configured, the sync engine (`src/lib/sync/engine.ts`) pushes the outbox, pulls changes by `updated_at`, and listens on Supabase Realtime so the other device updates within about a second. Conflicts resolve as last-write-wins, which is safe for a single user.
- **Money** is stored as integer paise and never as floats (`src/lib/money.ts`).
- **Database schema**, row-level security, the derived balances view and the daily recurring-bill job live in `supabase/migrations/` (apply in order).

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run build
```

With no env vars set, the app runs in **local mode**. Data stays in the browser and starts with demo data, which you can clear from Settings.

## Connecting Supabase (later)

1. Create a Supabase project and run every file in `supabase/migrations/` in order (`0001_init.sql`, `0002_…`, `0003_…`).
2. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. For automatic SMS/email forwarding, also set `SUPABASE_SECRET_KEY` (server only).
3. Add the same vars on Vercel and deploy.
