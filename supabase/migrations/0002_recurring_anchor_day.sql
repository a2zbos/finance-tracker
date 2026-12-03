-- Recurring bills keep their day of month.
-- Before: next_due advanced by "+ 1 month" from itself, so a bill due on the 31st became the
-- 28th after February and stayed there. Now each rule remembers its anchor day (1–31) and every
-- occurrence lands on that day, clamped to the month's length.

alter table public.recurring_rules
  add column anchor_day smallint check (anchor_day between 1 and 31);

-- Existing rules: best guess is the day they're currently due on (already-drifted rules can't be recovered).
update public.recurring_rules set anchor_day = extract(day from next_due)::smallint where anchor_day is null;

-- Mirrors nextOccurrence() in src/lib/dates.ts.
create or replace function public.next_occurrence(d date, cadence text, anchor int)
returns date language sql immutable set search_path = '' as $$
  select case
    when cadence = 'weekly' then d + 7
    else (
      select make_date(
        extract(year from m)::int,
        extract(month from m)::int,
        least(coalesce(anchor, extract(day from d)::int),
              extract(day from (m + interval '1 month - 1 day'))::int))
      from (select date_trunc('month', d)
                   + case when cadence = 'monthly' then interval '1 month' else interval '1 year' end as m) x
    )
  end
$$;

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
      r.next_due := public.next_occurrence(r.next_due, r.cadence, r.anchor_day);
    end loop;
    update public.recurring_rules set next_due = r.next_due where id = r.id;
  end loop;
end $$;
