-- AEDEN address and location from https://www.berlin.de/en/clubs/8870937-4469452-aeden.en.html.
insert into public.clubs (
  slug, name, district, address, latitude, longitude, color, category
)
values (
  'aeden', 'AEDEN', 'Kreuzberg', 'Schleusenufer 3, 10997 Berlin',
  52.49725, 13.44928, '#f97316', 'club'
)
on conflict (slug) do nothing;

-- Announced dates through February 2027. Sources:
-- https://ra.co/clubs/187744/events
-- https://www.tip-berlin.de/event/freenetica/
-- https://friendslist.de/de/events/groove-street
insert into public.events (
  club_slug, event_date, event_time, event_end_date, event_end_time,
  description, djs, event_end_estimated
)
values
  ('aeden', '2026-12-11', '23:00', '2026-12-12', '09:00',
    'Anechoic x Pikante — Techno Night', 'djbounty3000, August Kind', false),
  ('aeden', '2026-12-12', '23:00', '2026-12-13', '09:00',
    'Anechoic x Pikante — Trance Night', null, false),
  ('aeden', '2026-12-18', '23:00', '2026-12-19', '09:00',
    'Freenetica Crew', 'Alberto Tolo, Sciahri, Hertz Collision, Toni Ba, Jacopo Forli, Linda Shiro, Soffice, Gabrielle, Mat Hex, Hassen, Bløem, Rasalas, Phreenetic', false),
  ('aeden', '2027-02-20', '23:00', '2027-02-21', '09:00',
    'Groove Street', null, false)
on conflict (club_slug, event_date) do nothing;
