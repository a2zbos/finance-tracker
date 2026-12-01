-- Paisa: personal finance tracker schema
-- Money is stored as bigint paise. Every row is owned by auth.uid() and soft-deleted for sync.

create extension if not exists pg_cron;

-- ---------- helpers ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  currency text not null default 'INR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- core tables ----------
create table public.accounts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null check (kind in ('bank','cash','upi_wallet','credit_card','loan')),
  opening_balance bigint not null default 0,
  color text not null,
  icon text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.categories (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  kind text not null check (kind in ('expense','income')),
  icon text not null,
  color text not null,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.recurring_rules (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  type text not null check (type in ('expense','income')),
  amount bigint not null check (amount > 0),
  category_id uuid references public.categories,
  account_id uuid not null references public.accounts,
  cadence text not null check (cadence in ('weekly','monthly','yearly')),
  next_due date not null,
  active boolean not null default true,
  is_subscription boolean not null default false,
  auto_log boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.transactions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('expense','income','transfer')),
  amount bigint not null check (amount > 0),
  account_id uuid not null references public.accounts,
  to_account_id uuid references public.accounts,
  category_id uuid references public.categories,
  occurred_at timestamptz not null,
  note text not null default '',
  payment_method text not null default 'upi' check (payment_method in ('upi','card','cash','netbanking','other')),
  tags text[] not null default '{}',
  recurring_rule_id uuid references public.recurring_rules,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (type <> 'transfer' or (to_account_id is not null and to_account_id <> account_id))
);

create table public.budgets (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  category_id uuid not null references public.categories,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.goals (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  target bigint not null check (target > 0),
  target_date date,
  icon text not null,
  color text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.goal_contributions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  goal_id uuid not null references public.goals,
  amount bigint not null,
  occurred_at timestamptz not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.holdings (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null check (kind in ('mutual_fund','stock','fd','crypto','epf_ppf','gold','other')),
  invested bigint not null default 0,
  current_value bigint not null default 0,
  sip_amount bigint,
  as_of timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.net_worth_snapshots (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  assets bigint not null,
  liabilities bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, month)
);

-- ---------- triggers, indexes, RLS, realtime (same for every synced table) ----------
do $$
declare t text;
begin
  foreach t in array array['accounts','categories','recurring_rules','transactions','budgets','goals',
                           'goal_contributions','holdings','net_worth_snapshots']
  loop
    execute format('create trigger touch before insert or update on public.%I
                    for each row execute function public.touch_updated_at()', t);
    execute format('create index %I on public.%I (user_id, updated_at)', t || '_sync_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all
                    using (user_id = (select auth.uid()))
                    with check (user_id = (select auth.uid()))', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

create index transactions_user_time_idx on public.transactions (user_id, occurred_at desc);

alter table public.profiles enable row level security;
create policy "own profile" on public.profiles for all
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create trigger touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------- account balances (derived, never stored) ----------
create or replace view public.account_balances with (security_invoker = true) as
select a.id, a.user_id, a.name,
  a.opening_balance
  + coalesce(sum(case
      when t.type = 'income'  and t.account_id = a.id then t.amount
      when t.type = 'expense' and t.account_id = a.id then -t.amount
      when t.type = 'transfer' and t.account_id = a.id then -t.amount
      when t.type = 'transfer' and t.to_account_id = a.id then t.amount
      else 0 end), 0) as balance
from public.accounts a
left join public.transactions t
  on (t.account_id = a.id or t.to_account_id = a.id) and t.deleted_at is null
where a.deleted_at is null
group by a.id;

-- ---------- recurring: log due items daily ----------
-- Once Supabase is connected this job is the only writer of recurring transactions
-- (the client-side catch-up runs only in local mode), so there are no duplicates.
create or replace function public.materialize_recurring()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select * from public.recurring_rules
           where active and auto_log and deleted_at is null and next_due <= current_date
  loop
    while r.next_due <= current_date loop
      insert into public.transactions (id, user_id, type, amount, account_id, category_id,
                                       occurred_at, note, payment_method, tags, recurring_rule_id)
      values (gen_random_uuid(), r.user_id, r.type, r.amount, r.account_id, r.category_id,
              (r.next_due + time '12:00') at time zone 'Asia/Kolkata', r.name, 'upi',
              case when r.is_subscription then array['subscription'] else '{}' end, r.id)
      on conflict do nothing;
      r.next_due := case r.cadence
        when 'weekly' then r.next_due + 7
        when 'monthly' then (r.next_due + interval '1 month')::date
        else (r.next_due + interval '1 year')::date end;
    end loop;
    update public.recurring_rules set next_due = r.next_due where id = r.id;
  end loop;
end $$;

-- 00:30 UTC ≈ 06:00 IST
select cron.schedule('materialize-recurring', '30 0 * * *', $$select public.materialize_recurring()$$);
