-- Refreshed from club calendars and ticket listings checked on 2026-12-03.
-- Berghain: https://www.berghain.berlin/en/program/archive/2026/12/
-- Tresor: https://tresorberlin.com/club/events/
-- About Blank: https://berlin.ohschonhell.de/orte/about+blank/299
-- Heideglühen: https://heidegluehen.berlin/monatsvorschau/
-- Ritter Butzke: https://club.ritterbutzke.com/events
-- OST: https://clubost.de/
-- OXI: https://de.ra.co/clubs/184646
-- Renate: https://de.ra.co/events/2498052
-- KitKatClub: https://ra.co/events/2595959
-- Further KitKatClub dates and lineups:
-- https://events.musicofourdesire.com/venue/kitkatclub/events/upcoming
-- https://www.konzertsuche.de/berlin/kitkatclub
-- Sisyphos: https://dashboard.sisyphos-berlin.net/kalender-media/kalender-studio54.php?view=list&offset=1&iframeId=iframe-list

-- Sisyphos publishes weekend events that run from Friday night until Monday
-- morning. Keep the existing 72-hour bound while allowing that venue's dates.
alter table public.events drop constraint if exists events_valid_interval;
alter table public.events add constraint events_valid_interval check (
  (
    extract(month from event_date) = 12
    and extract(day from event_date) = 31
    and event_end_date + event_end_time > event_date + event_time
    and event_end_date + event_end_time <= event_date + event_time + interval '72 hours'
  )
  or (
    club_slug = 'sisyphos'
    and (extract(month from event_date) <> 12 or extract(day from event_date) <> 31)
    and event_end_date + event_end_time > event_date + event_time
    and event_end_date + event_end_time <= event_date + event_time + interval '72 hours'
  )
  or (
    (extract(month from event_date) <> 12 or extract(day from event_date) <> 31)
    and club_slug <> 'sisyphos'
    and event_end_date >= event_date
    and event_end_date <= event_date + 2
    and (
      event_end_date <> event_date + 2
      or (extract(isodow from event_date) = 6 and event_end_time <= time '06:00')
    )
    and (
      event_end_date <> event_date + 1
      or extract(isodow from event_end_date) <> 1
      or event_end_time <= time '06:00'
    )
  )
);

-- The OXI listing moved the Nu-Gabberz event from Dec 12 to Dec 15.
update public.events
set event_date = date '2026-12-15',
    event_time = time '23:00',
    event_end_date = date '2026-12-16',
    event_end_time = time '08:00',
    description = 'GiB & Hakke pres. The Final Edition of Nu-GABBERZ',
    djs = 'Astrid Gnosis, Technokool, Kamafaka, Barebone, Viscerale, Dj Cvntface, FLUCC, LØUS, GM1 (IT), Marcie (2), Megaira, Olmatri, Osiris (2), Dagobird',
    event_end_estimated = true,
    updated_at = now()
where club_slug = 'oxi'
  and event_date = date '2026-12-12'
  and description ilike 'GiB & Hakke%';

insert into public.events (
  club_slug, event_date, event_time, event_end_date, event_end_time,
  description, djs, event_end_estimated
)
values
  ('berghain', '2026-12-03', '22:00', '2026-12-04', '08:00',
    'Hyper Real @Säule', 'Iarna Live, Denham Audio, Kutmah, MA SHA, Opium Hum', true),
  ('berghain', '2026-12-04', '22:00', '2026-12-05', '10:00',
    'Your Love @Panorama Bar', 'Kalypso Bang Live, Lakuti b2b Tama Sumo, NM DJ, Yvonne Turner', true),
  ('berghain', '2026-12-05', '23:59', '2026-12-07', '06:00',
    'Klubnacht', 'DJ Maria., DJ Rush, Fadi Mohem, Kr!z, Kyle Geiger, Ogazón, Red Rooms; BASHKKA, Derrick Carter, Ferg b2b Brennan, Fiedel, Luke Solomon, Rosie Ama, Tal Fussman', true),
  ('berghain', '2026-12-10', '22:00', '2026-12-11', '08:00',
    'weeeirdos @Säule', 'DJ Skin, Fumi, James Newmarch b2b Voicedrone, Lolsnake', true),
  ('berghain', '2026-12-11', '22:00', '2026-12-12', '10:00',
    'Time Passages @Panorama Bar', 'Binh, Craig Richards, Leo Leal, Sandrien, Skatman', true),
  ('berghain', '2026-12-12', '22:00', '2026-12-14', '06:00',
    'Geburtstags Klubnacht', 'Blawan Live, Akua, Andy Martin, Cecilia Tosh, Christian AB, Decoder, Emily Jeanne, Joel Mull, Stranger, Zvrra; Barbara Preisinger, Cosmo, Head High, Jane Fitz, Karine, LADYMONIX, Makam, MATISA, Shakolin, Victor, Yamarchy; Joy Guidry Live, KMRU Live, Annna, GAVSBORG, Marylou, Richard Akingbehin', true),
  ('berghain', '2026-12-17', '22:00', '2026-12-18', '08:00',
    'Aufnahme + Wiedergabe @Säule', 'Flirren Live, Friedemann Kootz, Henryk Gericke, Mijk van Dijk, Philipp Strobel', true),
  ('berghain', '2026-12-18', '22:00', '2026-12-19', '10:00',
    'LIVE FROM EARTH', 'Silicia Live, Adrián Mills, Boys Noize, Brutalismus 3000, Kavari, MCR-T, TSVI; DJ AYA, DJ Gigola, George Daniel, Kamma, Nikki Nair, Pablo Bozzi, Povoa, Southstar', true),
  ('berghain', '2026-12-19', '23:59', '2026-12-21', '06:00',
    'Klubnacht', 'Ben Klock, DJ Red, Dustin Zahn, Inox Traxx, Jesse G, Nastia Reigel, Sterac; Antal, Aurora Halal, Avalon Emerson, DJ Dustin, HUNEE, Paquita Gordon, Polygonia, Roi Perez', true),
  ('berghain', '2026-12-25', '22:00', '2026-12-26', '10:00',
    'Finest XMAS @Panorama Bar', 'Margaret Dygas, nd_baumecker, Shonky', true),
  ('berghain', '2026-12-26', '23:59', '2026-12-28', '06:00',
    'Holy Klubnacht', 'Dasha Rush, Decka, DHÆÜR, Isabel Soto, LYRIC, Marcal, Oscar Mulero', true),

  ('tresor', '2026-12-04', '23:00', '2026-12-05', '08:00',
    'Tresor: The Continuous Present', 'Adlas, Any Mello, Lee Gamble, HAMY; Yushh, Peder Mannerfelt, yungfya', true),
  ('tresor', '2026-12-05', '23:00', '2026-12-06', '10:00',
    'Tresor Klubnacht', 'Cressida, Laura van Hal, Charlton, Sunil Sharpe; Eric Cloutier b2b XDB - All Night Long', true),
  ('tresor', '2026-12-07', '23:00', '2026-12-08', '08:00',
    'Singularity', 'Gloria Rose, Howler, Stanislav Tolkachev', true),
  ('tresor', '2026-12-09', '23:00', '2026-12-10', '08:00',
    'Tresor New Faces hosted by Playhaus', 'Julien Charles, STAANA, Neutran, V€$T MANNIE, Bridontknow', true),
  ('tresor', '2026-12-11', '23:00', '2026-12-12', '08:00',
    'Tresor meets Bailey Ibbs', 'Mosai, Elisa Bee, Bailey Ibbs, JKS; Poly Chain, Plant43, Impérieux, Briain', true),
  ('tresor', '2026-12-12', '23:00', '2026-12-13', '10:00',
    'Tresor Klubnacht', 'Soraya, Psyk & ORBE, Quiet Husband, MAEDON; Clé & Eva Be, Erik Luebs, Tapirus', true),
  ('tresor', '2026-12-14', '23:00', '2026-12-15', '08:00',
    'Singularity', 'Jynki, Lucia Lu, Peachlyfe, Projekt Gestalten', true),
  ('tresor', '2026-12-16', '23:00', '2026-12-17', '08:00',
    'Tresor New Faces hosted by Scheißmukke', 'ALKARLINE, Full Multi, Zarling; Miss Italia', true),
  ('tresor', '2026-12-18', '23:00', '2026-12-19', '08:00',
    'Tresor Records Night', 'Function, Sarah Wreath, Sender Berlin, Sleeparchive; Dreimal T', true),
  ('tresor', '2026-12-19', '23:00', '2026-12-20', '10:00',
    'Tresor: True Spirit', 'Janina, Mareena, Stojche, Zenker Brothers; Aloe b2b Vaccaro', true),
  ('tresor', '2026-12-21', '23:00', '2026-12-22', '08:00',
    'Singularity', 'Antigone, Inverse Element, Lamaste, Paula Sanz', true),
  ('tresor', '2026-12-23', '23:00', '2026-12-24', '08:00',
    'Tresor New Faces', 'Fabian Kienzler, Nocturne, Short Finger; 3rdv b2b eveava', true),
  ('tresor', '2026-12-28', '23:00', '2026-12-29', '08:00',
    'Tresor invites Floorplan x FJAAK', 'Augusto Taito, Morgenstern, Shaleen; DJ Westfa, FJAAK, Floorplan', true),
  ('tresor', '2026-12-29', '23:00', '2026-12-30', '08:00',
    'Tresor invites Richie Hawtin: Minus+', 'BLZS, Nadia Struiwigh, Reece Pritchard, Salbany; Ackermann, Kristin Velvet, Marc Houle Live, Richie Hawtin', true),
  ('tresor', '2026-12-30', '23:00', '2026-12-31', '08:00',
    'Tresor: Final Knall', 'Carmen Electro, IMOGEN, Colin Benders Live, UFO95 Live, VCO; Daniel Avery, Katy De Jesus, Sabine Hoffmann, .VRIL & Cecilia Tosh Live Hybrid', true),
  ('tresor', '2026-12-31', '21:00', '2027-01-01', '10:00',
    'Tresor: New Year''s Eve 2026/27', 'Developer, Hadone b2b Vera Grace, Reka Zalan, Sarah Sommers Live, Stephanie Sykes b2b KUSS, Z.I.P.P.O; Camion Bazar, Fireground Live, Handmade, Karina & Marc Schneider, Nicole b2b Troy Vladislavovich, Tal Fussman; Doctora Amor, SALIMATA', true),
  ('tresor', '2027-01-01', '23:00', '2027-01-02', '08:00',
    'Tresor: New Year''s Day 2027', 'Justine Perry, Lemarie, Paula Koski, Red Rooms; SXCL, Valeria', true),
  ('tresor', '2027-01-02', '23:00', '2027-01-03', '08:00',
    'Tresor: Still Awake?!', 'Bloody Mary, Jonas Xenon, Mareena, Regis, The Lady Machine; Josh Caffé, MASCHA, Mister Willis b2b Sparkling Water Dreams, Sepehr', true),

  ('about-blank', '2026-12-05', '23:00', '2026-12-07', '06:00',
    'REINKARNATION', 'DICE, Kamäleon, Blame the Booker, Limoncello, Pavelo Promillo, BENITO, Alexa Fluor, Elias Nuit, NÁSSIA', true),
  ('about-blank', '2026-12-11', '23:00', '2026-12-12', '08:00',
    'NO GRAVITY x GROOVE STREET', null, true),
  ('about-blank', '2026-12-12', '23:00', '2026-12-14', '06:00',
    'Amsterdam Techno Records / DEPOT BERLIN', 'Angel Negrin, Solvados, Jasmin Giovanazzi, DEN!SE, Martxas, STASIC, Bokaric, s:mash, SIUL (1)', true),
  ('about-blank', '2026-12-19', '23:00', '2026-12-21', '06:00',
    'DUALISM', 'KLING&KLANG, DJ Henk, Mareike Bautz, Charleen Herzig, bbymeister, Blossmbae, jeanska, Krash Cora, Limoncello, Rocko Garoni, ZOEVITA', true),

  ('heidegluehen', '2026-12-05', '16:00', '2026-12-06', '06:00',
    'Heideglühen #44', 'Alexander Skancke, Valley Dolly, Moxie, Ferrari, Sevensol, Stenger, Daniel Paul', false),
  ('heidegluehen', '2026-12-12', '16:00', '2026-12-13', '10:00',
    'Heideglühen #45', null, false),

  ('ritter-butzke', '2026-12-05', '22:00', '2026-12-06', '06:00',
    'MICHAEL CANITROT / DON DIABLO', 'Michael Canitrot, Don Diablo, Lovra, Annie O', true),
  ('ritter-butzke', '2026-12-11', '22:00', '2026-12-12', '06:00',
    'Eskalation / MUKKIMIAU & MAX JONI', 'Die Gebrüder Brett, KaaCee KomaCasper, Justin Prince, SAGEZZA, MUKKIMIAU, MAX JONI', true),
  ('ritter-butzke', '2026-12-12', '22:00', '2026-12-13', '06:00',
    'Format:B, Susi & Paula, vom Feisten, Rallo & Henso', null, true),
  ('ritter-butzke', '2026-12-18', '22:00', '2026-12-19', '06:00',
    'Deborah De Luca', 'Deborah De Luca, TOMMA, Rad.Lez', true),
  ('ritter-butzke', '2026-12-25', '22:00', '2026-12-26', '06:00',
    'House of Giving', null, true),
  ('ritter-butzke', '2026-12-31', '22:00', '2027-01-01', '10:00',
    'Hippie New Year / Sachsentrance HNY', null, true),

  ('wilde-renate', '2026-12-12', '16:00', '2026-12-13', '10:00',
    'Renate Klubnacht & Daytime with Manolita, Dabbs Traxx, Alison Swing & Slate', 'Manolita, Dabbs Traxx, Alison Swing, Slate', true),
  ('wilde-renate', '2026-12-31', '22:00', '2027-01-03', '10:00',
    'Renate NYE 60h w/ Skee Mask, ferrari rot, Running Hot, CEM, Rachel Noon, Mattias El Mansouri', 'AGILY, Amy Dabbs, AAMIROO, Aalia Iraki, alizé.e, ATTA, ATZENPUNK, Camilla Rae, CEM, Christa K, DJ CHICHI, elliephunk, eric.a, ferrari rot, Florian Pas, groovyjuri, Huijari, JD Typo, karete bu, le0never, lex_shockwerk, Lush Lab, Lyo., Manolo, Maryisonacid, M A R, Matriark, MATRIX3K, Mattias El Mansouri, moe., nadia (npc), Okouru, Organza, Pino Peña, Rachel Noon, Rafush, Richie Beige, Rill, Robin Flux, Running Hot, SAM (9), SENERGI, Skee Mask, SKEW KREW, SOCIAL VLAD, Tino Machauer, Vio PRG, wallflower_, xupid, Ana Selina', false),

  ('club-ost', '2026-12-03', '23:00', '2026-12-04', '08:00',
    'SAVORY', null, true),
  ('club-ost', '2026-12-10', '23:00', '2026-12-11', '08:00',
    'SAVORY', null, true),
  ('club-ost', '2026-12-17', '23:00', '2026-12-18', '08:00',
    'SAVORY', null, true),
  ('club-ost', '2026-12-24', '23:00', '2026-12-25', '08:00',
    'Xmas Free Rave', null, true),

  ('oxi', '2026-12-12', '19:00', '2026-12-12', '23:00',
    'DRAG BINGO with Amy Strong', null, true),

  ('kitkatclub', '2026-12-10', '20:00', '2026-12-11', '06:00',
    'PSYCHO Collage (3er Edition)', 'Daora, Ari, Francee', true),
  ('kitkatclub', '2026-12-11', '22:00', '2026-12-12', '09:00',
    'The Mystic Rose meets DJOANNA & MA FAIZA', 'DJJoyrider, Lars Lee, DJOANNA, Ma Faiza, Die Mantis', true),
  ('kitkatclub', '2026-12-14', '22:00', '2026-12-15', '06:00',
    'Electric Monday / SYMBIOTIKKA Family Special', null, true),
  ('kitkatclub', '2026-12-17', '22:00', '2026-12-18', '06:00',
    'Seven Sins: The Last Sin of 2026', 'John Fick, Ron Squirt, Serpentoso', true),
  ('kitkatclub', '2026-12-18', '22:00', '2026-12-19', '08:00',
    'PiepShow - DecemberPiep', 'David Strasser, FLEXTASY, Illuminati_Techno, NÚRIA (DE), Yves Meyer, Juan Del Chambo, Me.rseis, KEN (DE), DJ Divinity, PADERKID, Jupiter Gatling, Adriana A', true),
  ('kitkatclub', '2026-12-21', '22:00', '2026-12-22', '06:00',
    'Electric Monday Christmas Party @KitKat Club', 'Robert Owens, Frankie Flowerz, Ricardo Rodriguez', true),
  ('kitkatclub', '2026-12-23', '22:00', '2026-12-24', '06:00',
    'SYMBIOTIKKA at KitKat Berlin', 'Charlotte Lion, GHOST DE, DJ Jordan, LadyBird aka C.J. Parker', true),
  ('kitkatclub', '2026-12-25', '20:00', '2026-12-26', '09:00',
    'PSYCHO X-Mas / LIMINAL', 'Ari Denaro', true),
  ('kitkatclub', '2026-12-28', '22:00', '2026-12-29', '06:00',
    'Electric Monday on 2 Floors @KitKat: Cruising into 2027', 'HARRIS, Diana May, Frankie Flowerz, Norman Weber, Ricardo Rodriguez', true),
  ('kitkatclub', '2026-12-30', '22:00', '2026-12-31', '06:00',
    'SYMBIOTIKKA at KitKat Club Berlin', 'Bonq, DJ Emerson, Grace Thompson, DJ Jordan', true),

  ('sisyphos', '2026-12-04', '22:00', '2026-12-07', '10:00',
    'ENTERNAL FLAME', null, false),
  ('sisyphos', '2026-12-18', '22:00', '2026-12-21', '10:00',
    'DICHTE DENKENDE', null, false)
on conflict (club_slug, event_date) do update
set event_time = excluded.event_time,
    event_end_date = excluded.event_end_date,
    event_end_time = excluded.event_end_time,
    description = excluded.description,
    djs = excluded.djs,
    event_end_estimated = excluded.event_end_estimated,
    updated_at = now();

-- Prices verified against the live public sources on 2026-12-03.
update public.events
set entry_price = '€23',
    entry_price_complete = true,
    entry_price_source = 'https://ra.co/events/2572474',
    entry_price_checked_at = timestamptz '2026-12-03 11:20:00+00',
    updated_at = now()
where club_slug = 'tresor'
  and event_date = date '2026-12-05';

update public.events
set entry_price = 'Free entry until 00:30',
    entry_price_complete = false,
    entry_price_source = 'https://clubost.de/',
    entry_price_checked_at = timestamptz '2026-12-03 19:45:00+01',
    updated_at = now()
where club_slug = 'club-ost'
  and event_date in (date '2026-12-03', date '2026-12-10', date '2026-12-17');
