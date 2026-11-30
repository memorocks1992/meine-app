alter table public.reports add column if not exists terminal text;

alter table public.reports
  add constraint reports_ber_terminal_check
  check (
    (club_slug = 'ber-security' and terminal is not null and terminal in ('1', '2'))
    or (club_slug <> 'ber-security' and terminal is null)
  ) not valid;

create or replace view public.public_reports
with (security_barrier = true, security_invoker = false)
as
select id, club_slug, wait_minutes, entry_chance, mood, entry_range, created_at, event_id, terminal
from public.reports;
