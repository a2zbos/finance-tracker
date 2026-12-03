-- Auto-add from bank SMS / email.
-- 1. Accounts remember the last digits of their account/card numbers ("XX1234" in alerts).
-- 2. Ingest tokens let a phone automation or a Gmail script post alerts to /api/ingest.
--    Only a SHA-256 hash of each token is stored; the token itself is shown once in Settings.

alter table public.accounts
  add column last4 text[] not null default '{}'
  check (cardinality(last4) <= 6 and array_to_string(last4, ',') ~ '^([0-9]{3,6}(,[0-9]{3,6})*)?$');

create table public.ingest_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null default 'Automation' check (char_length(label) between 1 and 40),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index ingest_tokens_user_idx on public.ingest_tokens (user_id);

-- Users create, list and revoke (delete) their own tokens from the app. The webhook looks
-- tokens up with the secret key, which bypasses RLS.
alter table public.ingest_tokens enable row level security;
create policy "own tokens" on public.ingest_tokens for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
