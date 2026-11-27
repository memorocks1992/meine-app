-- Additional AEDEN events verified on 2026-11-27.
-- https://www.tip-berlin.de/event/puticlub/
-- https://events.musicofourdesire.com/event/wjjm-puticlub-presents-el-ultimo-puticlub-del-ano-vol-v-party-berlin-germany
-- https://ra.co/events/2544984
--
-- Prices change and the app only displays prices checked in the last 48 hours.
-- Do not populate entry_price with a stale one-off ticket-price snapshot.
insert into public.events (
  club_slug, event_date, event_time, event_end_date, event_end_time,
  description, djs, event_end_estimated
)
values
  ('aeden', '2026-11-28', '23:00', '2026-11-29', '08:00',
    'CANDYFLIP', 'Sköne, LÄUFF, YOVA, ARPL, Florelle, DJ KAIDO', false),
  ('aeden', '2026-12-04', '18:00', '2026-12-05', '06:00',
    'El Ultimo Puticlub del Año Vol V', null, false)
on conflict (club_slug, event_date) do nothing;
