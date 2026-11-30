insert into public.clubs (slug, name, district, address, latitude, longitude, color, category)
values (
  'ber-security', 'BER Security', 'Schönefeld',
  'Willy-Brandt-Platz, 12529 Schönefeld', 52.3651, 13.5098, '#38bdf8', 'other'
)
on conflict (slug) do nothing;

alter table public.live_updates drop constraint if exists live_updates_category_check;
alter table public.live_updates
  add constraint live_updates_category_check
  check (category in ('club', 'gastronomy', 'other'));

create or replace function public.assign_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  venue_category text;
  berlin_now timestamp without time zone := now() at time zone 'Europe/Berlin';
begin
  select category into venue_category
  from public.clubs
  where slug = new.club_slug and is_active;

  if venue_category is null then
    raise exception 'Reports are only accepted for active locations.'
      using errcode = 'P0001';
  end if;

  if venue_category = 'other' then
    if new.wait_minutes is null or new.entry_chance is not null
      or new.mood is not null or new.entry_range is not null then
      raise exception 'Only a wait time can be reported for this location.'
        using errcode = 'P0001';
    end if;
    new.event_id := null;
    return new;
  end if;

  if venue_category = 'gastronomy' then
    new.event_id := null;
    return new;
  end if;

  select event.id into new.event_id
  from public.events as event
  where event.club_slug = new.club_slug
    and event.event_date + event.event_time <= berlin_now
    and event.event_end_date + event.event_end_time > berlin_now
  order by event.event_date desc, event.event_time desc
  limit 1;

  if new.event_id is null then
    raise exception 'Reports are only accepted while a scheduled event is running.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.assign_report_event() from public, anon, authenticated;
