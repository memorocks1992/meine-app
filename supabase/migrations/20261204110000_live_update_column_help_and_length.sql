alter table public.live_updates
  alter column text type varchar(400);

comment on column public.live_updates.text is
  'Nachricht, die auf der Website angezeigt wird. Maximal 400 Zeichen.';
comment on column public.live_updates.datum is
  'Datum, das bei der Nachricht angezeigt wird. Steuert nicht die Veröffentlichung.';
comment on column public.live_updates.uhrzeit is
  'Uhrzeit, die bei der Nachricht angezeigt wird. Steuert nicht die Veröffentlichung.';
comment on column public.live_updates.id is
  'Eindeutige ID. Wird automatisch erzeugt und muss nicht eingegeben werden.';
comment on column public.live_updates.created_at is
  'Zeitpunkt der Veröffentlichung. Wird automatisch gesetzt; nach 48 Stunden läuft die Nachricht ab.';
comment on column public.live_updates.category is
  'Bereich der Nachricht: club für Clubs, gastronomy für Food oder other für Sonstiges. Standard: club.';
