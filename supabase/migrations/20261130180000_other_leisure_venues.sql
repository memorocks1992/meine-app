insert into public.clubs (slug, name, district, address, latitude, longitude, color, category)
values
  ('strandbad-ploetzensee', 'Strandbad Plötzensee', 'Wedding', 'Nordufer 26, 13351 Berlin', 52.54333, 13.32856, '#38bdf8', 'other'),
  ('vabali-spa-berlin', 'Vabali Spa Berlin', 'Moabit', 'Seydlitzstraße 6, 10557 Berlin', 52.5276, 13.3606, '#38bdf8', 'other')
on conflict (slug) do nothing;
