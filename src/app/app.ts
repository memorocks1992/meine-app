import { afterNextRender, Component, computed, ElementRef, OnDestroy, PLATFORM_ID, signal, ViewChild, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { environment } from '../environments/environment';
import { SupabaseService } from './supabase.service';
import { layoutMapLabels } from './map-label-layout';
import type { AdminReport, BerTerminal, ClubEvent, ForumComment, ForumPost, ForumReport, LiveUpdate, ManagedClub, NewReport, PublicReport } from './supabase.service';
import type { User } from '@supabase/supabase-js';
import type * as Leaflet from 'leaflet';

interface Club {
  id: string;
  name: string;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  color: string;
  category?: 'club' | 'gastronomy' | 'other';
  menu_url?: string | null;
  is_active?: boolean;
}

type MapCategory = 'club' | 'gastronomy' | 'other';
interface PartyNight {
  date: string;
  nextDay: string;
}

interface ReportDraft {
  waitMinutes: number | null;
  entryRange: string | null;
  entryChance: number | null;
  mood: number | null;
}

type ClubDataStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unconfigured';

const MAX_UPCOMING_EVENT_DAYS = 100;
const WAIT_REPORT_FRESHNESS_MS = 60 * 60 * 1000;
const EVENT_PRICE_FRESHNESS_MS = 48 * 60 * 60 * 1000;
const ENTRY_RANGES = ['Up to €10', '€10–15', '€15–20', '€20–30', '€30+'];
interface RestaurantMenuHighlight {
  name: string;
  price?: string;
}

const RESTAURANT_MENU_HIGHLIGHTS: Readonly<Record<string, readonly RestaurantMenuHighlight[]>> = {
  'zagros-gemuesekebap': [
    { name: 'Chicken & veggie kebab, dürüm and bowls' },
    { name: 'Selected Uber Eats menu items', price: '€10.50–€12.50' },
  ],
  'mustafa-gemuese-kebap': [
    { name: 'Vegetable kebab with chicken, veggie kebab, dürüm & grilled vegetables' },
    { name: 'Döner kebab (reported 18 May 2026)', price: '€7.50' },
  ],
  'oggis-gemuesekebab': [
    { name: 'Chicken & veggie kebab, cheese sandwich and wraps' },
    { name: 'Döner kebab (reported 2 June 2026)', price: '€7.50' },
  ],
  'nhas-city-chicken': [
    { name: 'Half-chicken menu: Classic', price: '€15.90' },
    { name: 'Half-chicken menu: Spezial', price: '€17.90' },
    { name: 'Crispy Wings (6 pieces)', price: '€7.90' },
    { name: 'Chicken bites (6 pieces)', price: '€8.90' },
    { name: 'Chicken wraps', price: 'from €6.90' },
  ],
  'rueyam-schoenhauser-allee': [
    { name: 'Chicken vegetable kebab' },
    { name: 'Vegetarian sandwich' },
    { name: 'Vegetable dürüm' },
  ],
  'zeit-fuer-brot-eberswalder': [
    { name: 'Cinnamon swirl bun' },
    { name: 'Chocolate swirl bun' },
    { name: 'Bread and rolls' },
  ],
};

function priceCategory(value: string | null): number {
  const legacy = ENTRY_RANGES.indexOf(value ?? '');
  if (legacy >= 0) return legacy;
  if (!value || !/^€(?:0|[1-9]\d?)$/.test(value)) return -1;
  const amount = Number(value.slice(1));
  return amount <= 10 ? 0 : amount <= 15 ? 1 : amount <= 20 ? 2 : amount <= 30 ? 3 : 4;
}

const CLUB_WEBSITE_URLS: Readonly<Record<string, string>> = {
  berghain: 'https://www.berghain.berlin/',
  aeden: 'https://aedenberlin.com/',
  sisyphos: 'https://sisyphos-berlin.net/',
  tresor: 'https://tresorberlin.com/',
  kitkatclub: 'https://kitkatclub.org/',
  'about-blank': 'https://aboutblank.li/',
  'wilde-renate': 'https://www.renate.cc/',
  'club-der-visionaere': 'https://clubdervisionaere.com/',
  'ritter-butzke': 'https://club.ritterbutzke.com/',
  schwuz: 'https://www.schwuz.de/',
  'rso-berlin': 'https://rso.berlin/',
  heidegluehen: 'https://heidegluehen.berlin/',
  'club-ost': 'https://clubost.de/',
  kater: 'https://www.katerclub.de/',
};

export function getReportEventNotice(
  status: ClubDataStatus,
  hasEvent: boolean,
  clubName: string,
): string | null {
  if (status === 'ready' && !hasEvent) {
    return `There is currently no event registered for ${clubName}. Reports can only be submitted while an event is running.`;
  }
  if (status === 'loading' || status === 'idle') {
    return 'Event availability is still being checked. Please try again in a moment.';
  }
  if (status === 'error' || status === 'unconfigured') {
    return 'Event availability could not be verified. Please try again later.';
  }
  return null;
}

export interface ClubMetrics {
  waitMinutes: number | null;
  entryChance: number | null;
  mood: number | null;
  entryRange: string | null;
  latestWaitReportAt: string | null;
  latestWaitMinutes: number | null;
  count: number;
  source: 'live' | 'none';
}

const FORUM_POLICY_TERMS = [
  'arschloch', 'bastard', 'bitch', 'blödmann', 'cunt', 'dickhead', 'fuck', 'fucking',
  'hurensohn', 'idiot', 'moron', 'motherfucker', 'retard', 'schlampe', 'shit', 'slut',
  'spast', 'whore', 'wichser', 'wixer', 'hitler',
  'kill', 'murder', 'shoot', 'stab', 'bomb', 'umbringen', 'töten', 'erschießen', 'abstechen',
  'rape', 'molest', 'grooming', 'vergewaltig', 'missbrauch',
  'drogen', 'drugs', 'cocaine', 'kokain', 'heroin', 'meth', 'crack', 'ecstasy', 'mdma', 'ketamine', 'ketamin',
  'fentanyl', 'cannabis', 'marijuana', 'weed', 'haschisch', 'koks', 'gras', 'lsd',
];

const forumPolicyTermPattern = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:fuck\\s+you|${FORUM_POLICY_TERMS.join('|')})(?![\\p{L}\\p{N}])`,
  'iu',
);

export function getForumPolicyNotice(authorName: string, body: string): string | null {
  return forumPolicyTermPattern.test(`${authorName} ${body}`)
    ? 'This message may violate our Community Guidelines. Please remove insults, threats, abuse, and drug-related language.'
    : null;
}

function escapeHtml(value: string): string {
  const replacements: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (character) => replacements[character]);
}

function berlinParts(date: Date): Record<string, string> {
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
}

function partyNightDate(date: Date): Date {
  const parts = berlinParts(date);
  const night = new Date(Date.UTC(Number(parts['year']), Number(parts['month']) - 1, Number(parts['day'])));
  if (Number(parts['hour']) < 6) {
    night.setUTCDate(night.getUTCDate() - 1);
  }
  return night;
}

export function getPartyNightKey(date: Date): string {
  return partyNightDate(date).toISOString().slice(0, 10);
}

function berlinCalendarDate(date: Date, daysFromNow = 0): string {
  const parts = berlinParts(date);
  const calendarDate = new Date(Date.UTC(Number(parts['year']), Number(parts['month']) - 1, Number(parts['day'])));
  calendarDate.setUTCDate(calendarDate.getUTCDate() + daysFromNow);
  return calendarDate.toISOString().slice(0, 10);
}

export function getCurrentClubEvent(events: ClubEvent[], now: Date): ClubEvent | null {
  return events
    .filter((event) => isClubEventActive(event, now))
    .sort((left, right) =>
      `${right.event_date}T${right.event_time}`.localeCompare(`${left.event_date}T${left.event_time}`),
    )[0] ?? null;
}

export function getTonightClubEvent(events: ClubEvent[], now: Date): ClubEvent | null {
  const activeEvent = getCurrentClubEvent(events, now);
  if (activeEvent) return activeEvent;

  const today = berlinCalendarDate(now);
  const parts = berlinParts(now);
  const currentTime = `${today}T${parts['hour']}:${parts['minute']}:${parts['second']}`;
  return events
    .filter((event) => event.event_date === today
      && `${event.event_date}T${event.event_time.slice(0, 8)}` > currentTime)
    .sort((left, right) => left.event_time.localeCompare(right.event_time))[0] ?? null;
}

export function getFreshEventPrice(event: ClubEvent | null, now: Date): ClubEvent | null {
  const checkedAt = Date.parse(event?.entry_price_checked_at ?? '');
  if (!event?.entry_price || !event.entry_price_source || !Number.isFinite(checkedAt)
    || checkedAt > now.getTime() || now.getTime() - checkedAt > EVENT_PRICE_FRESHNESS_MS) {
    return null;
  }
  return event;
}

export function getReportOutliers(
  draft: Pick<ReportDraft, 'waitMinutes' | 'entryRange'>,
  reports: PublicReport[],
  eventId: string,
  now: Date,
): string[] {
  const recent = reports.filter((report) => {
    const time = Date.parse(report.created_at);
    return report.event_id === eventId && Number.isFinite(time)
      && time <= now.getTime() && now.getTime() - time <= WAIT_REPORT_FRESHNESS_MS;
  });
  const median = (values: number[]): number | null => {
    if (values.length < 3) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const waitMedian = median(recent.flatMap((report) => report.wait_minutes === null ? [] : [report.wait_minutes]));
  const priceMedian = median(recent.flatMap((report) => {
    const index = priceCategory(report.entry_range);
    return index < 0 ? [] : [index];
  }));
  const selectedPrice = priceCategory(draft.entryRange);
  const warnings: string[] = [];
  if (draft.waitMinutes !== null && waitMedian !== null && Math.abs(draft.waitMinutes - waitMedian) >= 90) {
    warnings.push(`Wait time: ${draft.waitMinutes} min; median of recent reports: ${waitMedian} min.`);
  }
  if (selectedPrice >= 0 && priceMedian !== null && Math.abs(selectedPrice - priceMedian) >= 2) {
    warnings.push(`Entry fee: ${draft.entryRange}; this differs considerably from recent reports.`);
  }
  return warnings;
}

export function isValidEventInterval(startDate: string, startTime: string, endDate: string, endTime: string): boolean {
  const start = Date.parse(`${startDate}T${startTime}:00Z`);
  const end = Date.parse(`${endDate}T${endTime}:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return false;
  }
  if (startDate.endsWith('-12-31')) {
    return end - start <= 72 * 60 * 60 * 1000;
  }
  const dateDifference = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  return dateDifference <= 2 * 86_400_000
    && (dateDifference <= 86_400_000
      || (new Date(`${startDate}T00:00:00Z`).getUTCDay() === 6 && endTime <= '06:00'))
    && (dateDifference === 0 || new Date(`${endDate}T00:00:00Z`).getUTCDay() !== 1 || endTime <= '06:00');
}

function isClubEventActive(event: ClubEvent, now: Date): boolean {
  const today = berlinCalendarDate(now);
  const parts = berlinParts(now);
  const currentDateTime = `${today}T${parts['hour']}:${parts['minute']}:${parts['second']}`;
  return `${event.event_date}T${event.event_time.slice(0, 8)}` <= currentDateTime
    && `${event.event_end_date}T${event.event_end_time.slice(0, 8)}` > currentDateTime;
}

export function getPartyNight(now: Date): PartyNight {
  const date = partyNightDate(now);
  const formatDate = (value: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(value);

  return {
    date: formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    nextDay: formatDate(new Date(date.getTime() + 86_400_000), { weekday: 'long' }),
  };
}

export function calculateClubMetrics(reports: PublicReport[], now: Date, eventId?: string): ClubMetrics {
  const eventDate = berlinCalendarDate(now);
  const liveReports = reports.filter((report) => {
    const timestamp = new Date(report.created_at).getTime();
    return Number.isFinite(timestamp)
      && timestamp <= now.getTime()
      && (eventId
        ? report.event_id === eventId
        : berlinCalendarDate(new Date(timestamp)) === eventDate);
  });

  const source: ClubMetrics['source'] = liveReports.length ? 'live' : 'none';

  const average = (values: Array<number | null>): number | null => {
    const present = values.filter((value): value is number => value !== null);
    return present.length
      ? Math.round((present.reduce((sum, value) => sum + value, 0) / present.length) * 10) / 10
      : null;
  };
  const priceCounts = new Map<string, number>();
  for (const report of liveReports) {
    if (report.entry_range) {
      priceCounts.set(report.entry_range, (priceCounts.get(report.entry_range) ?? 0) + 1);
    }
  }

  const entryRange = [...priceCounts.entries()]
    .sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;
  const waitReports = liveReports.filter((report) => report.wait_minutes !== null);
  const recentWaitReports = waitReports.filter((report) =>
    now.getTime() - Date.parse(report.created_at) <= WAIT_REPORT_FRESHNESS_MS,
  );
  const latestWaitReport = waitReports.reduce<PublicReport | null>((latest, report) =>
    !latest || Date.parse(report.created_at) > Date.parse(latest.created_at) ? report : latest,
  null);

  return {
    waitMinutes: average(recentWaitReports.map((report) => report.wait_minutes)),
    entryChance: average(liveReports.map((report) => report.entry_chance)),
    mood: average(liveReports.map((report) => report.mood)),
    entryRange,
    latestWaitReportAt: latestWaitReport?.created_at ?? null,
    latestWaitMinutes: latestWaitReport?.wait_minutes ?? null,
    count: liveReports.length,
    source,
  };
}

@Component({
  imports: [],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App implements OnDestroy {
  @ViewChild('mapElement') private mapElement?: ElementRef<HTMLDivElement>;

  protected readonly selectedClub = signal<Club | null>(null);
  protected readonly selectedMapCategory = signal<MapCategory>('club');
  protected readonly foodSchemaUnavailable = signal(false);
  protected readonly partyNight = signal(getPartyNight(new Date()));
  private readonly currentTime = signal(new Date());
  protected readonly todayWeekday = computed(() =>
    new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'Europe/Berlin' }).format(this.currentTime()),
  );
  protected readonly currentCalendarDate = signal(berlinCalendarDate(new Date()));
  protected readonly clubsWithEventsToday = signal<Set<string>>(new Set());
  private readonly eventIntervalsToday = signal<ClubEvent[]>([]);
  protected readonly meterSegments = Array.from({ length: 10 }, (_, index) => index + 1);
  protected readonly entryPriceInput = signal('');
  protected readonly reportTerminal = signal<BerTerminal | null>(null);
  protected readonly entryPriceInvalid = computed(() =>
    this.entryPriceInput() !== '' && !/^\d{1,2}$/.test(this.entryPriceInput()),
  );
  protected readonly reportDraft = signal<ReportDraft>({
    waitMinutes: null,
    entryRange: null,
    entryChance: null,
    mood: null,
  });
  protected readonly reportReady = computed(() => {
    const draft = this.reportDraft();
    if (!this.officialPrice()?.entry_price_complete && this.entryPriceInvalid()) return false;
    if (this.isWaitOnly(this.selectedClub())) {
      return draft.waitMinutes !== null && (this.selectedClub()?.id !== 'ber-security' || this.reportTerminal() !== null);
    }
    return draft.waitMinutes !== null
      || (draft.entryRange !== null && !this.officialPrice()?.entry_price_complete)
      || draft.entryChance !== null
      || draft.mood !== null;
  });
  protected readonly reportOpen = signal(false);
  protected readonly reportEventNotice = signal<string | null>(null);
  protected readonly communityNoticeOpen = signal(true);
  protected readonly historyOpen = signal(false);
  protected readonly programOpen = signal(false);
  protected readonly addressOpen = signal(false);
  protected readonly addressCopyStatus = signal<'idle' | 'copying' | 'success' | 'error'>('idle');
  protected readonly reportStatus = signal<'idle' | 'submitting' | 'success' | 'error'>('idle');
  protected readonly reportError = signal<string | null>(null);
  protected readonly reportWarnings = signal<string[]>([]);
  private readonly reportWarningEventId = signal<string | null>(null);
  protected readonly forumPosts = signal<ForumPost[]>([]);
  protected readonly forumPage = signal(1);
  protected readonly forumPageSize = 10;
  protected readonly forumTotalCount = signal(0);
  protected readonly openForumReply = signal<string | null>(null);
  protected readonly forumPageCount = computed(() => Math.ceil(this.forumTotalCount() / this.forumPageSize));
  protected readonly forumPageNumbers = computed(() =>
    Array.from({ length: this.forumPageCount() }, (_, index) => index + 1),
  );
  protected readonly forumReports = signal<ForumReport[]>([]);
  protected readonly forumStatus = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  protected readonly forumBusy = signal(false);
  protected readonly forumError = signal<string | null>(null);
  protected readonly forumNotice = signal<string | null>(null);
  protected readonly forumPolicyNotice = signal<string | null>(null);
  protected readonly forumDisclaimerAccepted = signal(false);
  protected readonly clubMetrics = signal<ClubMetrics | null>(null);
  protected readonly clubReports = signal<PublicReport[]>([]);
  protected readonly berTerminalMetrics = computed(() =>
    (['1', '2'] as const).map((terminal) => ({
      terminal,
      metrics: calculateClubMetrics(this.clubReports().filter((report) => report.terminal === terminal), this.currentTime()),
    })),
  );
  protected readonly recentClubReports = computed(() => this.clubReports().slice(0, 15));
  protected readonly clubEvents = signal<ClubEvent[]>([]);
  protected readonly upcomingClubEvents = computed(() =>
    this.clubEvents()
      .filter((event) => {
        const today = this.currentCalendarDate();
        if (event.event_end_date !== today) {
          return event.event_end_date > today;
        }
        const parts = berlinParts(this.currentTime());
        return event.event_end_time > `${parts['hour']}:${parts['minute']}:${parts['second']}`;
      })
      .sort((left, right) => left.event_date.localeCompare(right.event_date)),
  );
  protected readonly tonightEvent = computed(() => getTonightClubEvent(this.clubEvents(), this.currentTime()));
  protected readonly tonightEventStartsLater = computed(() => {
    const event = this.tonightEvent();
    return event !== null && event.event_date === this.currentCalendarDate()
      && !isClubEventActive(event, this.currentTime());
  });
  protected readonly officialPrice = computed(() => getFreshEventPrice(this.tonightEvent(), this.currentTime()));
  protected readonly clubDataStatus = signal<ClubDataStatus>('idle');
  protected readonly adminOpen = signal(false);
  protected readonly adminUser = signal<User | null>(null);
  protected readonly adminBusy = signal(false);
  protected readonly adminError = signal<string | null>(null);
  protected readonly adminNotice = signal<string | null>(null);
  protected readonly adminTab = signal<'clubs' | 'events' | 'updates' | 'reports' | 'forum'>('clubs');
  protected readonly adminClubs = signal<ManagedClub[]>([]);
  protected readonly adminEvents = signal<ClubEvent[]>([]);
  protected readonly adminReports = signal<AdminReport[]>([]);
  protected readonly adminLiveUpdates = signal<LiveUpdate[]>([]);
  protected readonly liveUpdates = signal<LiveUpdate[]>([]);
  protected readonly activeLiveUpdate = computed(() => this.liveUpdates().find((update) =>
    (update.category ?? 'club') === this.selectedMapCategory(),
  ) ?? null);
  protected readonly editingClub = signal<ManagedClub | null>(null);
  protected readonly visibleClubs = computed(() => this.clubs().filter((club) =>
    club.is_active !== false && (club.category ?? 'club') === this.selectedMapCategory(),
  ));
  protected readonly clubCount = computed(() => this.visibleClubs().length);
  protected readonly activeAdminClubs = computed(() =>
    this.adminClubs().filter((club) => club.is_active && (club.category ?? 'club') === 'club'),
  );
  protected readonly backendConfigured: boolean;
  protected readonly clubs = signal<Club[]>([
    { id: 'berghain', name: 'Berghain', district: 'Friedrichshain', address: 'Am Wriezener Bahnhof, 10243 Berlin', latitude: 52.5112, longitude: 13.4437, color: '#fb7185' },
    { id: 'aeden', name: 'AEDEN', district: 'Kreuzberg', address: 'Schleusenufer 3, 10997 Berlin', latitude: 52.49725, longitude: 13.44928, color: '#f97316' },
    { id: 'sisyphos', name: 'Sisyphos', district: 'Rummelsburg', address: 'Hauptstraße 15, 10317 Berlin', latitude: 52.4945, longitude: 13.4982, color: '#fbbf24' },
    { id: 'tresor', name: 'Tresor', district: 'Mitte', address: 'Köpenicker Straße 70, 10179 Berlin', latitude: 52.5101, longitude: 13.4186, color: '#38bdf8' },
    { id: 'kitkatclub', name: 'KitKatClub', district: 'Mitte', address: 'Köpenicker Straße 76, 10179 Berlin', latitude: 52.5095, longitude: 13.4198, color: '#c084fc' },
    { id: 'about-blank', name: 'about:blank', district: 'Friedrichshain', address: 'Markgrafendamm 24c, 10245 Berlin', latitude: 52.503, longitude: 13.4693, color: '#4ade80' },
    { id: 'wilde-renate', name: 'Wilde Renate', district: 'Stralau', address: 'Alt-Stralau 70, 10245 Berlin', latitude: 52.4985, longitude: 13.4667, color: '#fb923c' },
    { id: 'club-der-visionaere', name: 'Club der Visionäre', district: 'Treptow', address: 'Am Flutgraben 1, 12435 Berlin', latitude: 52.4941, longitude: 13.4201, color: '#2dd4bf' },
    { id: 'ritter-butzke', name: 'Ritter Butzke', district: 'Kreuzberg', address: 'Ritterstraße 24–27, 10969 Berlin', latitude: 52.502, longitude: 13.4107, color: '#f472b6' },
    { id: 'schwuz', name: 'SchwuZ', district: 'Neukölln', address: 'Rollbergstraße 26, 12053 Berlin', latitude: 52.4814, longitude: 13.431, color: '#a3e635' },
    { id: 'rso-berlin', name: 'RSO.Berlin', district: 'Niederschöneweide', address: 'Schnellerstraße 137, 12439 Berlin', latitude: 52.4558, longitude: 13.5105, color: '#818cf8' },
    { id: 'heidegluehen', name: 'Heideglühen', district: 'Moabit', address: 'Seestraße 1, 13353 Berlin', latitude: 52.5413, longitude: 13.3405, color: '#f87171' },
    { id: 'club-ost', name: 'Club OST', district: 'Stralau', address: 'Alt-Stralau 1–2, 10245 Berlin', latitude: 52.5001, longitude: 13.4718, color: '#e879f9' },
    { id: 'kater', name: 'Kater Blau', district: 'Friedrichshain', address: 'Holzmarktstraße 25, 10243 Berlin', latitude: 52.5125, longitude: 13.4297, color: '#a78bfa' },
    { id: 'suess-war-gestern', name: 'Süß war gestern', district: 'Friedrichshain', address: 'Wühlischstraße 43, 10245 Berlin', latitude: 52.5086027, longitude: 13.4610994, color: '#fb7185' },
    { id: 'oxi', name: 'OXI', district: 'Lichtenberg', address: 'Wiesenweg 1–4, 10365 Berlin', latitude: 52.5076121, longitude: 13.4749435, color: '#22d3ee' },
    { id: 'ber-security', name: 'BER Security', district: 'Schönefeld', address: 'Willy-Brandt-Platz, 12529 Schönefeld', latitude: 52.3651, longitude: 13.5098, color: '#38bdf8', category: 'other' },
    { id: 'strandbad-ploetzensee', name: 'Strandbad Plötzensee', district: 'Wedding', address: 'Nordufer 26, 13351 Berlin', latitude: 52.54333, longitude: 13.32856, color: '#38bdf8', category: 'other' },
    { id: 'vabali-spa-berlin', name: 'Vabali Spa Berlin', district: 'Moabit', address: 'Seydlitzstraße 6, 10557 Berlin', latitude: 52.5276, longitude: 13.3606, color: '#38bdf8', category: 'other' },
    { id: 'zagros-gemuesekebap', name: 'ZAGROS Gemüsekebap', district: 'Kreuzberg', address: 'Skalitzer Straße 100, 10997 Berlin', latitude: 52.4996514, longitude: 13.4283848, color: '#f5bb55', category: 'gastronomy', menu_url: 'https://www.ubereats.com/de/store/zagros-gemuse-kebap/spsL3h59Vv22VMw2Bcwogg' },
    { id: 'mustafa-gemuese-kebap', name: 'Mustafa’s Gemüse Kebap', district: 'Kreuzberg', address: 'Mehringdamm 33, 10961 Berlin', latitude: 52.493485, longitude: 13.3885619, color: '#f5bb55', category: 'gastronomy', menu_url: 'https://speisekarte.menu/restaurants/berlin/mustafas-gemuese-kebap-4/menu' },
    { id: 'oggis-gemuesekebab', name: 'Oggi’s Gemüsekebab', district: 'Mitte', address: 'Döberitzer Straße 1, 10557 Berlin', latitude: 52.5294618, longitude: 13.3688309, color: '#f5bb55', category: 'gastronomy', menu_url: 'https://intravel.net/de/berlin/restaurants-cafes/oggis-gemusekebab' },
    { id: 'nhas-city-chicken', name: 'Nhas City Chicken', district: 'Mitte', address: 'Torstraße 125, 10119 Berlin', latitude: 52.5298592, longitude: 13.4004233, color: '#f5bb55', category: 'gastronomy', menu_url: 'https://citychickennhas.de/menu' },
    { id: 'rueyam-schoenhauser-allee', name: 'Rüyam Gemüse Kebab', district: 'Prenzlauer Berg', address: 'Schönhauser Allee 44a, 10435 Berlin', latitude: 52.5405338, longitude: 13.4125814, color: '#f5bb55', category: 'gastronomy', menu_url: 'https://rueyam.de/#food' },
    { id: 'zeit-fuer-brot-eberswalder', name: 'Zeit für Brot', district: 'Prenzlauer Berg', address: 'Eberswalder Straße 26, 10437 Berlin', latitude: 52.5413255, longitude: 13.4115081, color: '#f5bb55', category: 'gastronomy', menu_url: 'https://zeitfuerbrot.com/en/menu' },
  ]);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly supabase = inject(SupabaseService);
  private readonly markers = new Map<string, Leaflet.Marker>();
  private readonly mapConnectors = new Map<string, Leaflet.Polyline>();
  private readonly labelOffsets = new Map<string, readonly [number, number]>([
    ['berghain', [90, -80]],
    ['sisyphos', [160, 20]],
    ['tresor', [-170, -105]],
    ['kitkatclub', [-155, -25]],
    ['about-blank', [-50, 50]],
    ['wilde-renate', [195, 20]],
    ['club-der-visionaere', [-120, 100]],
    ['ritter-butzke', [-180, 35]],
    ['schwuz', [0, 70]],
    ['club-ost', [175, -75]],
    ['kater', [-110, -55]],
    ['suess-war-gestern', [10, -85]],
    ['oxi', [160, -75]],
  ]);
  private readonly compactLabelOffsets = new Map<string, readonly [number, number]>([
    ['berghain', [2, -66]],
    ['sisyphos', [-16, -66]],
    ['tresor', [-54, -49]],
    ['kitkatclub', [-67, -15]],
    ['about-blank', [-19, 4]],
    ['wilde-renate', [0, 31]],
    ['club-der-visionaere', [-106, 43]],
    ['ritter-butzke', [-108, 12]],
    ['schwuz', [-24, 63]],
    ['rso-berlin', [-68, 6]],
    ['club-ost', [7, -150]],
    ['kater', [-32, -60]],
    ['suess-war-gestern', [-65, -38]],
    ['oxi', [5, -65]],
  ]);
  private leaflet?: typeof import('leaflet');
  private map?: Leaflet.Map;
  private destroyed = false;
  private compactLayout = false;
  private partyNightInterval?: ReturnType<typeof setInterval>;
  private liveUpdateExpiryTimer?: ReturnType<typeof setTimeout>;
  private readonly refreshPartyNight = () => {
    const now = new Date();
    const previousEventId = this.tonightEvent()?.id ?? null;
    this.currentTime.set(now);
    this.adminLiveUpdates.update((updates) =>
      updates.filter((update) => Date.parse(update.created_at) + 48 * 60 * 60 * 1000 > now.getTime()),
    );
    this.partyNight.set(getPartyNight(now));
    this.refreshActiveClubIcons();
    const calendarDate = berlinCalendarDate(now);
    const dateChanged = calendarDate !== this.currentCalendarDate();
    if (dateChanged) {
      this.currentCalendarDate.set(calendarDate);
      this.clubsWithEventsToday.set(new Set());
      this.refreshClubIcons();
      void this.loadTodayEventClubs();
      const club = this.selectedClub();
      if (club) {
        this.clubMetrics.set(null);
        this.clubReports.set([]);
        void this.loadClubData(club);
      }
    }
    if (!dateChanged && previousEventId !== (this.tonightEvent()?.id ?? null)) {
      this.clubsWithEventsToday.set(new Set());
      this.refreshClubIcons();
      void this.loadTodayEventClubs();
      const club = this.selectedClub();
      if (club) {
        this.clubMetrics.set(null);
        this.clubReports.set([]);
        void this.loadClubData(club);
      }
    }
  };
  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      this.refreshPartyNight();
    }
  };
  private readonly handleResize = () => {
    this.compactLayout = (this.mapElement?.nativeElement.clientWidth ?? 0) < 600;
    this.map?.invalidateSize();
    this.refreshClubIcons();
  };

  constructor() {
    this.backendConfigured = this.supabase.isConfigured;
    this.setupUmami();
    afterNextRender(() => {
      this.partyNightInterval = setInterval(this.refreshPartyNight, 30_000);
      window.addEventListener('focus', this.refreshPartyNight);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      void this.restoreAdminSession();
      void this.loadPublicClubs();
      void this.loadPublicLiveUpdate();
      void this.loadTodayEventClubs();
      void this.initializeMap();
    });
  }

  private setupUmami(): void {
    if (!isPlatformBrowser(this.platformId) || !environment.umamiWebsiteId) {
      return;
    }
    const hostname = window.location.hostname.toLowerCase();
    const browserNavigator = navigator as Navigator & { msDoNotTrack?: string };
    if (
      hostname === 'localhost'
      || hostname === '127.0.0.1'
      || hostname === '0.0.0.0'
      || hostname.endsWith('.local')
      || browserNavigator.doNotTrack === '1'
      || browserNavigator.msDoNotTrack === '1'
    ) {
      return;
    }
    if (document.querySelector('script[data-umami="true"]')) {
      return;
    }
    const script = document.createElement('script');
    script.defer = true;
    script.src = 'https://cloud.umami.is/script.js';
    script.dataset['websiteId'] = environment.umamiWebsiteId;
    script.dataset['umami'] = 'true';
    document.head.appendChild(script);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (isPlatformBrowser(this.platformId)) {
      window.removeEventListener('resize', this.handleResize);
      window.removeEventListener('focus', this.refreshPartyNight);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.partyNightInterval) {
      clearInterval(this.partyNightInterval);
    }
    if (this.liveUpdateExpiryTimer) {
      clearTimeout(this.liveUpdateExpiryTimer);
    }
    this.map?.remove();
  }

  protected clearSelection(): void {
    this.selectClub(null);
  }

  protected setMapCategory(category: MapCategory): void {
    if (this.selectedMapCategory() === category) return;
    this.selectedMapCategory.set(category);
    this.selectClub(null);
    this.refreshClubIcons();
    if (category === 'other') {
      this.fitOtherLocations();
    } else {
      this.map?.setView([52.51, 13.405], 11);
    }
  }

  private fitOtherLocations(): void {
    const venues = this.visibleClubs();
    if (venues.length && this.map && this.leaflet) {
      this.map.fitBounds(this.leaflet.latLngBounds(venues.map((venue) => [venue.latitude, venue.longitude])), {
        padding: [70, 70], maxZoom: 13,
      });
    }
  }

  protected isGastronomy(club: Club | null): boolean {
    return club?.category === 'gastronomy';
  }

  protected isWaitOnly(club: Club | null): boolean {
    return club !== null && club.category !== undefined && club.category !== 'club';
  }

  protected restaurantMenuHighlights(clubId: string): readonly RestaurantMenuHighlight[] {
    return RESTAURANT_MENU_HIGHLIGHTS[clubId] ?? [];
  }

  protected clubWebsiteUrl(clubId: string): string | null {
    return CLUB_WEBSITE_URLS[clubId] ?? null;
  }

  protected toggleAddress(): void {
    this.addressOpen.update((open) => !open);
    this.addressCopyStatus.set('idle');
  }

  protected async copyClubAddress(club: Club): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !navigator.clipboard?.writeText) {
      this.addressCopyStatus.set('error');
      return;
    }
    this.addressCopyStatus.set('copying');
    try {
      await navigator.clipboard.writeText(club.address);
      if (this.selectedClub()?.id === club.id && this.addressOpen()) {
        this.addressCopyStatus.set('success');
      }
    } catch {
      if (this.selectedClub()?.id === club.id && this.addressOpen()) {
        this.addressCopyStatus.set('error');
      }
    }
  }

  protected toggleReport(): void {
    if (this.reportStatus() === 'submitting') return;
    this.reportOpen.update((open) => !open);
    this.reportWarnings.set([]);
    this.reportStatus.set('idle');
    this.reportError.set(null);
    this.reportEventNotice.set(null);
  }

  protected acknowledgeForumDisclaimer(): void {
    this.forumDisclaimerAccepted.set(true);
  }

  protected acknowledgeCommunityNotice(): void {
    this.communityNoticeOpen.set(false);
  }

  protected setWaitMinutes(waitMinutes: number): void {
    this.updateReportDraft({ waitMinutes });
  }

  protected setWaitMinutesFromSlider(event: Event): void {
    this.setWaitMinutes(Number((event.target as HTMLInputElement).value));
  }

  protected clearWaitMinutes(): void {
    this.updateReportDraft({ waitMinutes: null });
  }

  protected setReportTerminal(terminal: BerTerminal): void {
    this.reportTerminal.set(terminal);
    this.reportStatus.set('idle');
    this.reportError.set(null);
  }

  protected setEntryPrice(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.entryPriceInput.set(value);
    this.updateReportDraft({ entryRange: /^\d{1,2}$/.test(value) ? `€${Number(value)}` : null });
  }

  protected setEntryChance(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.updateReportDraft({ entryChance: value });
  }

  protected setMood(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.updateReportDraft({ mood: value });
  }

  protected isMeterActive(value: number | null, segment: number): boolean {
    return value !== null && segment <= value;
  }

  protected async submitReport(confirmed = false): Promise<void> {
    const club = this.selectedClub();
    const isWaitOnly = this.isWaitOnly(club);
    const currentEvent = getCurrentClubEvent(this.clubEvents(), new Date());
    if (isWaitOnly && this.foodSchemaUnavailable()) {
      this.reportStatus.set('error');
      this.reportError.set(`${this.isGastronomy(club) ? 'Food' : 'Other'} reports are temporarily unavailable. Please try again later.`);
      return;
    }
    if (!club || !this.reportReady() || this.reportStatus() === 'submitting') {
      return;
    }
    if (confirmed && (isWaitOnly || this.reportWarnings().length === 0
      || this.reportWarningEventId() !== currentEvent?.id)) {
      this.reportWarnings.set([]);
      this.reportEventNotice.set('The event or your report changed. Please review and submit again.');
      return;
    }
    const eventNotice = isWaitOnly ? null : getReportEventNotice(
      this.clubDataStatus(), currentEvent !== null, club.name,
    );
    if (eventNotice) {
      this.reportEventNotice.set(eventNotice);
      return;
    }
    this.reportEventNotice.set(null);
    this.reportStatus.set('submitting');
    this.reportError.set(null);

    try {
      const draft = this.reportDraft();
      if (!confirmed && !isWaitOnly) {
        const event = currentEvent!;
        const reports = await this.supabase.loadClubReports(club.id, event.id);
        if (this.selectedClub()?.id !== club.id || !this.reportOpen() || this.reportDraft() !== draft
          || getCurrentClubEvent(this.clubEvents(), new Date())?.id !== event.id) {
          if (this.selectedClub()?.id === club.id) {
            this.reportStatus.set('idle');
            this.reportEventNotice.set('The event or your report changed. Please review and submit again.');
          }
          return;
        }
        const warnings = getReportOutliers(
          { ...draft, entryRange: this.officialPrice()?.entry_price_complete ? null : draft.entryRange },
          reports, event.id, new Date(),
        );
        if (warnings.length) {
          this.reportWarnings.set(warnings);
          this.reportWarningEventId.set(event.id);
          this.reportStatus.set('idle');
          return;
        }
      }
      this.reportWarnings.set([]);
      const visitorId = this.supabase.getVisitorId();
      const terminal = this.reportTerminal();
      const report: NewReport = {
        club_slug: club.id,
        visitor_id: visitorId,
        wait_minutes: draft.waitMinutes,
        entry_chance: isWaitOnly ? null : draft.entryChance,
        mood: isWaitOnly ? null : draft.mood,
        entry_range: isWaitOnly || this.officialPrice()?.entry_price_complete ? null : draft.entryRange,
        ...(club.id === 'ber-security' && terminal ? { terminal } : {}),
      };
      await this.supabase.submitReport(report);
      if (this.selectedClub()?.id !== club.id) return;
      this.reportStatus.set('success');
      this.reportDraft.set({ waitMinutes: null, entryChance: null, mood: null, entryRange: null });
      this.reportTerminal.set(null);
      this.entryPriceInput.set('');
      await this.loadClubData(club);
    } catch (error) {
      console.error('Unable to check or submit the anonymous club report.', error);
      if (this.selectedClub()?.id !== club.id) return;
      this.reportStatus.set('error');
      this.reportError.set(`Could not check or submit your report. ${this.getErrorMessage(error)}`);
    }
  }

  protected async createForumPost(clubSlug: string, authorName: string, body: string, form: HTMLFormElement): Promise<void> {
    const author = authorName.trim();
    const text = body.trim();
    if (this.checkForumPolicy(author, text)) {
      return;
    }
    if (!author || !text || author.length > 40 || text.length > 2000) {
      this.forumError.set('Enter a name (up to 40 characters) and a post (up to 2,000 characters).');
      return;
    }

    this.forumBusy.set(true);
    this.forumError.set(null);
    this.forumNotice.set(null);
    try {
      await this.supabase.createForumPost(clubSlug, author, text);
      form.reset();
      this.forumNotice.set('Your post has been published.');
      this.forumPage.set(1);
      await this.loadForum(clubSlug, 1);
    } catch (error) {
      console.error('Unable to publish forum post.', error);
      this.forumError.set(this.getErrorMessage(error));
    } finally {
      this.forumBusy.set(false);
    }
  }

  protected async createForumComment(
    postId: string,
    authorName: string,
    body: string,
    form: HTMLFormElement,
  ): Promise<void> {
    const author = authorName.trim();
    const text = body.trim();
    if (this.checkForumPolicy(author, text)) {
      return;
    }
    if (!author || !text || author.length > 40 || text.length > 1000) {
      this.forumError.set('Enter a name (up to 40 characters) and a reply (up to 1,000 characters).');
      return;
    }

    this.forumBusy.set(true);
    this.forumError.set(null);
    this.forumNotice.set(null);
    try {
      await this.supabase.createForumComment(postId, author, text);
      form.reset();
      this.openForumReply.set(null);
      this.forumNotice.set('Your reply has been published.');
      const clubSlug = this.selectedClub()?.id;
      if (clubSlug) {
        await this.loadForum(clubSlug);
      }
    } catch (error) {
      console.error('Unable to publish forum reply.', error);
      this.forumError.set(this.getErrorMessage(error));
    } finally {
      this.forumBusy.set(false);
    }
  }

  protected async toggleForumLike(post: ForumPost): Promise<void> {
    this.forumBusy.set(true);
    this.forumError.set(null);
    try {
      await this.supabase.setForumLike(post.id, !post.liked_by_visitor);
      const clubSlug = this.selectedClub()?.id;
      if (clubSlug) {
        await this.loadForum(clubSlug);
      }
    } catch (error) {
      console.error(`Unable to update like for forum post ${post.id}.`, error);
      this.forumError.set(this.getErrorMessage(error));
    } finally {
      this.forumBusy.set(false);
    }
  }

  protected async toggleForumCommentLike(comment: ForumComment): Promise<void> {
    this.forumBusy.set(true);
    this.forumError.set(null);
    try {
      await this.supabase.setForumCommentLike(comment.id, !comment.liked_by_visitor);
      const clubSlug = this.selectedClub()?.id;
      if (clubSlug) {
        await this.loadForum(clubSlug);
      }
    } catch (error) {
      console.error(`Unable to update like for forum reply ${comment.id}.`, error);
      this.forumError.set(this.getErrorMessage(error));
    } finally {
      this.forumBusy.set(false);
    }
  }

  protected async loadForumPage(page: number): Promise<void> {
    const clubSlug = this.selectedClub()?.id;
    if (!clubSlug || page < 1 || page > this.forumPageCount() || page === this.forumPage()) {
      return;
    }
    this.forumPage.set(page);
    await this.loadForum(clubSlug, page);
  }

  protected toggleForumReply(postId: string): void {
    this.openForumReply.update((currentPostId) => currentPostId === postId ? null : postId);
    this.forumError.set(null);
  }

  protected async reportForumTarget(targetType: 'post' | 'comment', targetId: string): Promise<void> {
    if (!window.confirm(`Report this ${targetType} to the moderators?`)) {
      return;
    }
    const reason = window.prompt('Why are you reporting this content?', 'Inappropriate content');
    if (reason === null) {
      return;
    }

    const trimmedReason = reason.trim() || 'Inappropriate content';
    if (trimmedReason.length > 500) {
      this.forumError.set('The report reason must be 500 characters or fewer.');
      return;
    }

    this.forumBusy.set(true);
    this.forumError.set(null);
    this.forumNotice.set(null);
    try {
      await this.supabase.reportForumTarget(targetType, targetId, trimmedReason);
      this.forumNotice.set('Thank you. Your report has been sent to the moderators.');
    } catch (error) {
      console.error('Unable to report forum content.', error);
      this.forumError.set(this.getErrorMessage(error));
    } finally {
      this.forumBusy.set(false);
    }
  }

  protected formatForumTime(timestamp: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(timestamp));
  }

  protected async removeForumReportTarget(report: ForumReport): Promise<void> {
    if (!window.confirm(`Remove this reported ${report.target_type} and its replies?`)) {
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.deleteForumTarget(report);
      this.adminNotice.set('Reported forum content removed.');
      const clubSlug = this.selectedClub()?.id;
      await Promise.all([
        this.loadAdminForumReports(),
        ...(clubSlug ? [this.loadForum(clubSlug)] : []),
      ]);
    } catch (error) {
      console.error(`Unable to remove reported forum ${report.target_type}.`, error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async dismissForumReport(report: ForumReport): Promise<void> {
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.dismissForumReport(report.id);
      this.adminNotice.set('Forum report dismissed.');
      await this.loadAdminForumReports();
    } catch (error) {
      console.error(`Unable to dismiss forum report ${report.id}.`, error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async signInAdmin(email: string, password: string): Promise<void> {
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      const user = await this.supabase.signInAdmin(email, password);
      this.adminUser.set(user);
      this.adminNotice.set('Admin access verified.');
      await this.loadAdminDashboard();
    } catch (error) {
      console.error('Admin sign-in failed.', error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async signOutAdmin(): Promise<void> {
    this.adminBusy.set(true);
    this.adminError.set(null);
    try {
      await this.supabase.signOutAdmin();
      this.adminUser.set(null);
      this.adminClubs.set([]);
      this.adminEvents.set([]);
      this.adminReports.set([]);
      this.adminLiveUpdates.set([]);
      this.forumReports.set([]);
      this.adminNotice.set('You have been signed out.');
    } catch (error) {
      console.error('Admin sign-out failed.', error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async selectAdminTab(tab: 'clubs' | 'events' | 'updates' | 'reports' | 'forum'): Promise<void> {
    this.adminTab.set(tab);
    this.adminError.set(null);
    if (tab === 'clubs') {
      this.editingClub.set(null);
    }
    if (tab === 'forum') {
      try {
        await this.loadAdminForumReports();
      } catch (error) {
        console.error('Unable to load forum moderation reports.', error);
        this.adminError.set(this.getErrorMessage(error));
      }
    }
  }

  protected editClub(club: ManagedClub): void {
    this.editingClub.set(club);
    this.adminTab.set('clubs');
  }

  protected async saveClub(
    slug: string,
    name: string,
    district: string,
    address: string,
    latitude: string,
    longitude: string,
    color: string,
  ): Promise<void> {
    this.adminNotice.set(null);
    const trimmedSlug = slug.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmedSlug)
      || !name.trim()
      || !district.trim()
      || !address.trim()
      || !/^#[\da-f]{6}$/i.test(color)) {
      this.adminError.set('Complete every club field and use a lowercase URL-safe slug.');
      return;
    }
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      this.adminError.set('Enter valid coordinates for the club.');
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.saveClub({
        slug: trimmedSlug,
        name: name.trim(),
        district: district.trim(),
        address: address.trim(),
        latitude: lat,
        longitude: lng,
        color,
        is_active: this.editingClub()?.is_active ?? true,
        category: this.editingClub()?.category ?? 'club',
        menu_url: this.editingClub()?.menu_url ?? null,
      });
      this.editingClub.set(null);
      this.adminNotice.set('Club saved.');
      await this.loadAdminDashboard();
    } catch (error) {
      console.error('Unable to save club.', error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async toggleClubActive(club: ManagedClub): Promise<void> {
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.setClubActive(club.slug, !club.is_active);
      this.adminNotice.set(club.is_active ? 'Club hidden from visitors.' : 'Club is visible to visitors.');
      await this.loadAdminDashboard();
    } catch (error) {
      console.error(`Unable to update club ${club.slug}.`, error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async saveEvent(
    clubSlug: string,
    eventDate: string,
    eventTime: string,
    eventEndDate: string,
    eventEndTime: string,
    description: string,
    djs: string,
  ): Promise<void> {
    this.adminNotice.set(null);
    if (!clubSlug || !description.trim()
      || !eventDate || !eventTime || !eventEndDate || !eventEndTime
      || eventDate < berlinCalendarDate(new Date())
      || eventDate > berlinCalendarDate(new Date(), MAX_UPCOMING_EVENT_DAYS)
      || eventEndDate > berlinCalendarDate(new Date(), MAX_UPCOMING_EVENT_DAYS + 3)
      || !isValidEventInterval(eventDate, eventTime, eventEndDate, eventEndTime)) {
      this.adminError.set(`Choose valid event start and end times within the next ${MAX_UPCOMING_EVENT_DAYS} days.`);
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.saveEvent({
        club_slug: clubSlug,
        event_date: eventDate,
        event_time: eventTime,
        event_end_date: eventEndDate,
        event_end_time: eventEndTime,
        description: description.trim(),
        djs: djs.trim() || null,
      });
      this.adminNotice.set('Event saved.');
      await this.loadAdminDashboard();
      await this.loadTodayEventClubs();
      const selected = this.selectedClub();
      if (selected?.id === clubSlug) {
        await this.loadClubData(selected);
      }
    } catch (error) {
      console.error('Unable to save event.', error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async deleteEvent(event: ClubEvent): Promise<void> {
    if (!window.confirm(`Delete the event “${event.description}”?`)) {
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.deleteEvent(event.id);
      this.adminNotice.set('Event deleted.');
      await this.loadAdminDashboard();
      await this.loadTodayEventClubs();
    } catch (error) {
      console.error(`Unable to delete event ${event.id}.`, error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected adminLiveUpdatesForCategory(category: MapCategory): LiveUpdate[] {
    return this.adminLiveUpdates().filter((update) => (update.category ?? 'club') === category);
  }

  protected async postLiveUpdate(
    category: MapCategory,
    date: string,
    time: string,
    message: string,
    form: HTMLFormElement,
  ): Promise<void> {
    this.adminNotice.set(null);
    if (!date || !time || !message.trim()) {
      this.adminError.set('Enter a date, time, and text before publishing the update.');
      return;
    }
    if (message.length > 400) {
      this.adminError.set('The live update message must not exceed 400 characters.');
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.createLiveUpdate({
        datum: date,
        uhrzeit: time,
        text: message.trim(),
        category,
      });
      form.reset();
      this.adminNotice.set(`${category === 'gastronomy' ? 'Food' : category === 'other' ? 'Other' : 'Clubs'} live update published.`);
      await this.loadAdminDashboard();
      await this.loadPublicLiveUpdate();
    } catch (error) {
      console.error(`Unable to publish ${category} live update.`, error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async deleteLiveUpdate(update: LiveUpdate): Promise<void> {
    if (!window.confirm(`Delete this live update? "${update.text}"`)) {
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.deleteLiveUpdate(update);
      this.adminNotice.set('Live update deleted.');
      await this.loadAdminDashboard();
      await this.loadPublicLiveUpdate();
    } catch (error) {
      console.error('Unable to delete live update.', error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected async deleteReport(report: AdminReport): Promise<void> {
    if (!window.confirm(`Remove this report for ${this.adminClubName(report.club_slug)}?`)) {
      return;
    }
    this.adminBusy.set(true);
    this.adminError.set(null);
    this.adminNotice.set(null);
    try {
      await this.supabase.deleteReport(report.id);
      this.adminNotice.set('Report removed.');
      await this.loadAdminDashboard();
    } catch (error) {
      console.error(`Unable to remove report ${report.id}.`, error);
      this.adminError.set(this.getErrorMessage(error));
    } finally {
      this.adminBusy.set(false);
    }
  }

  protected formatLiveUpdateDate(dateValue: string): string {
    const date = new Date(`${dateValue}T12:00:00Z`);
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Europe/Berlin',
    }).format(date);
  }

  protected formatLiveUpdateTime(timeValue: string): string {
    return timeValue.slice(0, 5);
  }

  protected formatReportTime(timestamp: string): string {
    const date = new Date(timestamp);
    const options: Intl.DateTimeFormatOptions = Date.now() - date.getTime() >= 24 * 60 * 60 * 1000
      ? { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
      : { hour: '2-digit', minute: '2-digit' };
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      ...options,
    }).format(date);
  }

  protected formatTimeAgo(timestamp: string): string {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60_000));
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hr ago`;
    const days = Math.floor(hours / 24);
    return `${days} d ago`;
  }

  protected describeReport(report: PublicReport): string {
    const details: string[] = [];
    if (report.club_slug === 'ber-security') {
      details.push(report.terminal ? `Terminal ${report.terminal}` : 'Terminal not specified');
    }
    if (report.wait_minutes !== null) {
      details.push(report.wait_minutes === 0 ? 'No wait' : `${report.wait_minutes} min wait`);
    }
    if (report.entry_chance !== null) {
      details.push(`Entry chance ${report.entry_chance}/10`);
    }
    if (report.mood !== null) {
      details.push(`Vibe ${report.mood}/10`);
    }
    if (report.entry_range) {
      details.push(report.entry_range);
    }
    return details.join(' · ');
  }

  protected formatEventDate(date: string, time?: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(new Date(`${date}T12:00:00Z`)) + (time ? ` ${time.slice(0, 5)}` : '');
  }

  protected adminClubName(slug: string): string {
    return this.adminClubs().find((club) => club.slug === slug)?.name ?? slug;
  }

  protected eventDateMinimum(): string {
    return berlinCalendarDate(new Date());
  }

  protected eventDateMaximum(): string {
    return berlinCalendarDate(new Date(), MAX_UPCOMING_EVENT_DAYS);
  }

  protected eventEndDateMaximum(): string {
    return berlinCalendarDate(new Date(), MAX_UPCOMING_EVENT_DAYS + 3);
  }

  protected metricCaption(): string {
    switch (this.clubDataStatus()) {
      case 'loading':
        return 'Loading reports…';
      case 'error':
        return 'Data could not be loaded';
      case 'unconfigured':
        return 'Connect Supabase to see reports';
      case 'ready': {
        const metrics = this.clubMetrics();
        if (!metrics || metrics.source === 'none') return this.isWaitOnly(this.selectedClub()) ? 'No reports yet' : 'No reports for this event yet';
        return this.isWaitOnly(this.selectedClub()) ? `${metrics.count} reports` : `${metrics.count} reports for this event`;
      }
      default:
        return 'No reports for this event yet';
    }
  }

  private async restoreAdminSession(): Promise<void> {
    if (!this.backendConfigured) {
      return;
    }
    try {
      this.adminUser.set(await this.supabase.getCurrentAdmin());
      if (this.adminUser()) {
        this.adminOpen.set(true);
        await this.loadAdminDashboard();
      }
    } catch (error) {
      console.error('Unable to restore the admin session.', error);
      this.adminError.set(this.getErrorMessage(error));
    }
  }

  private async loadAdminDashboard(): Promise<void> {
    try {
      const [clubs, events, reports, updates, forumReports] = await Promise.all([
        this.supabase.loadClubs(true),
        this.supabase.loadAdminEvents(),
        this.supabase.loadAdminReports(),
        this.supabase.loadLiveUpdates(100),
        this.supabase.loadForumReports(),
      ]);
      this.adminClubs.set(clubs);
      this.adminEvents.set(events);
      this.adminReports.set(reports);
      this.adminLiveUpdates.set(updates);
      this.forumReports.set(forumReports);
      this.clubs.set(clubs.filter((club) => club.is_active).map((club) => ({
        id: club.slug,
        name: club.name,
        district: club.district,
        address: club.address,
        latitude: club.latitude,
        longitude: club.longitude,
        color: club.color,
        category: club.category ?? 'club',
        menu_url: club.menu_url,
        is_active: club.is_active,
      })));
      this.refreshClubIcons();
      this.adminError.set(null);
    } catch (error) {
      console.error('Unable to load admin data.', error);
      this.adminError.set(this.getErrorMessage(error));
    }
  }

  private async loadPublicClubs(): Promise<void> {
    if (!this.backendConfigured) {
      return;
    }
    try {
      const clubs = await this.supabase.loadClubs();
      const hadOtherLocations = this.selectedMapCategory() === 'other' && this.visibleClubs().length > 0;
      this.foodSchemaUnavailable.set(false);
      this.clubs.set(clubs.map((club) => ({
        id: club.slug,
        name: club.name,
        district: club.district,
        address: club.address,
        latitude: club.latitude,
        longitude: club.longitude,
        color: club.color,
        category: club.category ?? 'club',
        menu_url: club.menu_url,
        is_active: club.is_active,
      })));
      this.refreshClubIcons();
      if (this.selectedMapCategory() === 'other' && !hadOtherLocations) this.fitOtherLocations();
    } catch (error) {
      console.error('Unable to load public clubs.', error);
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '42703'
        && 'message' in error && typeof error.message === 'string'
        && error.message.includes('clubs.category')) {
        this.foodSchemaUnavailable.set(true);
      }
    }
  }

  private async loadPublicLiveUpdate(): Promise<void> {
    if (!this.backendConfigured) {
      return;
    }
    try {
      const updates = (await Promise.all([
        this.supabase.loadLiveUpdates(1, 'club'),
        this.supabase.loadLiveUpdates(1, 'gastronomy'),
        this.supabase.loadLiveUpdates(1, 'other'),
      ])).flat();
      if (this.destroyed) {
        return;
      }
      if (this.liveUpdateExpiryTimer) {
        clearTimeout(this.liveUpdateExpiryTimer);
      }
      const currentTime = Date.now();
      const parsedUpdates = updates.map((update) => {
        const createdAt = Date.parse(update.created_at);
        if (!Number.isFinite(createdAt)) {
          throw new Error('Live update has an invalid publication timestamp.');
        }
        return { update, createdAt };
      });
      const currentUpdates = parsedUpdates
        .filter(({ createdAt }) => createdAt + 48 * 60 * 60 * 1000 > currentTime)
        .map(({ update }) => update);
      this.liveUpdates.set(currentUpdates);
      const nextExpiry = parsedUpdates
        .map(({ createdAt }) => createdAt + 48 * 60 * 60 * 1000)
        .filter((expiresAt) => expiresAt > currentTime)
        .sort((left, right) => left - right)[0];
      if (nextExpiry) {
        this.liveUpdateExpiryTimer = setTimeout(() => {
          void this.loadPublicLiveUpdate();
        }, nextExpiry - currentTime);
      }
    } catch (error) {
      console.error('Unable to load the public live update.', error);
    }
  }

  private async loadTodayEventClubs(): Promise<void> {
    if (!this.backendConfigured) {
      return;
    }
    const now = this.currentTime();
    const eventDate = berlinCalendarDate(now);
    try {
      const eventIntervals = await this.supabase.loadEventsOverlappingDate(eventDate);
      if (berlinCalendarDate(this.currentTime()) !== eventDate) {
        return;
      }
      this.eventIntervalsToday.set(eventIntervals);
      this.refreshActiveClubIcons();
    } catch (error) {
      console.error(`Unable to load event intervals overlapping ${eventDate}.`, error);
    }
  }

  private refreshActiveClubIcons(): void {
    const activeClubs = new Set(
      this.eventIntervalsToday()
        .filter((event) => isClubEventActive(event, this.currentTime()))
        .map((event) => event.club_slug),
    );
    const currentClubs = this.clubsWithEventsToday();
    if (activeClubs.size !== currentClubs.size
      || [...activeClubs].some((clubSlug) => !currentClubs.has(clubSlug))) {
      this.clubsWithEventsToday.set(activeClubs);
      this.refreshClubIcons();
    }
  }

  private async loadForum(clubSlug: string, page = this.forumPage()): Promise<void> {
    if (!this.backendConfigured) {
      this.forumStatus.set('idle');
      return;
    }

    this.forumStatus.set('loading');
    try {
      const result = await this.supabase.loadForumPosts(clubSlug, page, this.forumPageSize);
      if (this.selectedClub()?.id === clubSlug) {
        const pageCount = Math.ceil(result.totalCount / this.forumPageSize);
        const lastPage = Math.max(1, pageCount);
        if (page > lastPage) {
          this.forumPage.set(lastPage);
          await this.loadForum(clubSlug, lastPage);
          return;
        }
        this.forumPage.set(page);
        this.forumTotalCount.set(result.totalCount);
        this.forumPosts.set(result.posts);
        this.forumStatus.set('ready');
      }
    } catch (error) {
      console.error('Unable to load forum posts.', error);
      if (this.selectedClub()?.id === clubSlug) {
        this.forumStatus.set('error');
      }
    }
  }

  private async loadAdminForumReports(): Promise<void> {
    this.forumReports.set(await this.supabase.loadForumReports());
  }

  protected checkForumPolicy(authorName: string, body: string): boolean {
    const notice = getForumPolicyNotice(authorName, body);
    this.forumPolicyNotice.set(notice);
    if (notice) {
      this.forumError.set(null);
      this.forumNotice.set(null);
    }
    return notice !== null;
  }

  private async loadClubData(club: Club): Promise<void> {
    if (!this.backendConfigured) {
      this.clubDataStatus.set('unconfigured');
      return;
    }
    this.clubDataStatus.set('loading');
    const eventDate = this.currentCalendarDate();
    try {
      if (this.isWaitOnly(club)) {
        const reports = await this.supabase.loadWaitReports(club.id);
        if (this.selectedClub()?.id !== club.id || this.currentCalendarDate() !== eventDate) {
          return;
        }
        this.clubEvents.set([]);
        this.clubReports.set(reports);
        const now = new Date();
        this.currentTime.set(now);
        this.clubMetrics.set(calculateClubMetrics(reports, now));
        this.clubDataStatus.set('ready');
        return;
      }

      const events = await this.supabase.loadClubEvents(club.id);
      if (this.selectedClub()?.id !== club.id || this.currentCalendarDate() !== eventDate) {
        return;
      }
      this.clubEvents.set(events);
      const currentEvent = getCurrentClubEvent(events, this.currentTime());
      const reports = currentEvent
        ? await this.supabase.loadClubReports(club.id, currentEvent.id)
        : [];
      if (this.selectedClub()?.id !== club.id
        || this.currentCalendarDate() !== eventDate
        || (getCurrentClubEvent(events, this.currentTime())?.id ?? null) !== (currentEvent?.id ?? null)) {
        return;
      }
      this.clubReports.set(reports);
      this.clubMetrics.set(calculateClubMetrics(reports, new Date(), currentEvent?.id));
      this.clubDataStatus.set('ready');
    } catch (error) {
      console.error(`Unable to load public data for ${club.name}.`, error);
      if (this.selectedClub()?.id === club.id) {
        this.clubDataStatus.set('error');
      }
    }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P0001'
      && 'message' in error && typeof error.message === 'string') {
      if (error.message === 'Please wait 10 minutes before reporting this club again.') {
        return 'Please wait 10 minutes before reporting this location again.';
      }
      if (error.message === 'Reports are only accepted while a scheduled event is running.') {
        return 'Reports are currently unavailable for this location.';
      }
    }
    return 'An unexpected error occurred. Please try again.';
  }

  private async initializeMap(): Promise<void> {
    const container = this.mapElement?.nativeElement;
    if (!isPlatformBrowser(this.platformId) || !container || this.destroyed) {
      return;
    }

    const leafletModule = await import('leaflet') as typeof import('leaflet') & {
      default?: typeof import('leaflet');
    };
    const leaflet = leafletModule.default ?? leafletModule;
    if (this.destroyed) {
      return;
    }
    this.leaflet = leaflet;
    this.compactLayout = container.clientWidth < 600;

    this.map = leaflet.map(container, {
      center: [52.51, 13.405],
      zoom: 11,
      minZoom: 9,
      maxZoom: 18,
      scrollWheelZoom: false,
    });

    leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(this.map);

    window.addEventListener('resize', this.handleResize);
    this.map.on('moveend zoomend', this.layoutClubLabels);
    this.refreshClubIcons();
    if (this.selectedMapCategory() === 'other') this.fitOtherLocations();
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (!this.destroyed) this.layoutClubLabels();
      });
    }
  }

  private createClubIcon(
    leaflet: typeof import('leaflet'),
    club: Club,
    selected: boolean,
  ): Leaflet.DivIcon {
    const isGastronomy = club.category === 'gastronomy';
    const isOther = club.category === 'other';
    const [offsetX, offsetY] = isGastronomy || isOther
      ? [0, this.compactLayout ? -54 : -58]
      : this.compactLayout
        ? this.compactLabelOffsets.get(club.id) ?? [0, 0]
        : this.labelOffsets.get(club.id) ?? [0, 0];
    const hasEventToday = this.clubsWithEventsToday().has(club.id);
    const color = isGastronomy ? '#f5bb55' : isOther ? '#38bdf8' : hasEventToday ? '#4ade80' : '#f87171';
    const name = escapeHtml(club.name);
    const marker = isGastronomy || isOther
      ? ''
      : `<span class="club-map-anchor" style="--marker-color:${color}"></span>`;
    const locationPin = `<svg class="map-location-pin" style="--marker-color:${color}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22S5 14.8 5 9a7 7 0 1 1 14 0c0 5.8-7 13-7 13Z"/><circle cx="12" cy="9" r="2.5"/></svg>`;
    const labelPin = isGastronomy
      ? `<svg class="food-map-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v6m4-6v6M6 6h4m-2 3v12M16 3v18m0-18c3 2 4 5 4 8h-4" /></svg>`
      : '<span class="club-map-pin"></span>';
    return leaflet.divIcon({
      className: 'club-map-icon',
      html: `${locationPin}${marker}<span class="club-map-label${selected ? ' is-selected' : ''}" style="--marker-color:${color};--label-x:${offsetX}px;--label-y:${offsetY}px">${labelPin}${name}</span>`,
      iconSize: [1, 1],
      iconAnchor: [0, 0],
    });
  }

  private selectClub(club: Club | null): void {
    if (this.selectedClub()?.id !== club?.id) {
      this.forumDisclaimerAccepted.set(false);
      this.reportOpen.set(false);
      this.historyOpen.set(false);
      this.programOpen.set(false);
      this.addressOpen.set(false);
      this.addressCopyStatus.set('idle');
      this.reportStatus.set('idle');
      this.reportWarnings.set([]);
      this.reportError.set(null);
      this.reportEventNotice.set(null);
      this.reportDraft.set({
        waitMinutes: null,
        entryRange: null,
        entryChance: null,
        mood: null,
      });
      this.entryPriceInput.set('');
      this.reportTerminal.set(null);
      this.clubMetrics.set(null);
      this.clubReports.set([]);
      this.clubEvents.set([]);
      this.forumPosts.set([]);
      this.openForumReply.set(null);
      this.forumPage.set(1);
      this.forumTotalCount.set(0);
      this.forumError.set(null);
      this.forumNotice.set(null);
      this.forumStatus.set(club ? 'loading' : 'idle');
    }
    this.selectedClub.set(club);
    this.refreshClubIcons();
    if (club) {
      void this.loadClubData(club);
      void this.loadForum(club.id);
    } else {
      this.clubDataStatus.set('idle');
    }
  }

  private updateReportDraft(update: Partial<ReportDraft>): void {
    this.reportDraft.update((draft) => ({ ...draft, ...update }));
    this.reportWarnings.set([]);
    this.reportStatus.set('idle');
    this.reportError.set(null);
  }

  private refreshClubIcons(): void {
    if (!this.leaflet || !this.map) {
      return;
    }

    const activeClubs = this.visibleClubs();
    const activeIds = new Set(activeClubs.map((club) => club.id));
    for (const [id, marker] of this.markers) {
      if (!activeIds.has(id)) {
        marker.removeFrom(this.map);
        this.markers.delete(id);
      }
    }
    for (const [id, connector] of this.mapConnectors) {
      if (!activeIds.has(id)) {
        connector.removeFrom(this.map);
        this.mapConnectors.delete(id);
      }
    }

    if (this.selectedClub() && !activeIds.has(this.selectedClub()!.id)) {
      this.selectedClub.set(null);
      this.clubDataStatus.set('idle');
    }

    for (const club of activeClubs) {
      const marker = this.markers.get(club.id);
      if (marker) {
        marker.setLatLng([club.latitude, club.longitude]);
        marker.setIcon(this.createClubIcon(this.leaflet, club, club.id === this.selectedClub()?.id));
        marker.options.title = club.name;
        marker.options.alt = club.name;
        marker.getElement()?.setAttribute('title', club.name);
      } else {
        const newMarker = this.leaflet.marker([club.latitude, club.longitude], {
          icon: this.createClubIcon(this.leaflet, club, club.id === this.selectedClub()?.id),
          title: club.name,
          alt: club.name,
        }).addTo(this.map);
        newMarker.on('click', () => {
          const currentClub = this.clubs().find((item) => item.id === club.id);
          if (currentClub) {
            this.selectClub(this.selectedClub()?.id === currentClub.id ? null : currentClub);
          }
        });
        this.markers.set(club.id, newMarker);
      }
    }
    this.layoutClubLabels();
  }

  private readonly layoutClubLabels = (): void => {
    if (!this.map) return;
    const map = this.map;
    const size = map.getSize();
    const labels = this.clubs().flatMap((club) => {
      const marker = this.markers.get(club.id);
      const element = marker?.getElement()?.querySelector<HTMLElement>('.club-map-label');
      if (!marker || !element) return [];
      const point = map.latLngToContainerPoint(marker.getLatLng());
      const [preferredX, preferredY] = this.isWaitOnly(club)
        ? [(point.x < size.x / 2 ? -1 : 1) * (element.offsetWidth / 2 + 48), 0]
        : this.compactLayout
          ? this.compactLabelOffsets.get(club.id) ?? [0, 0]
          : this.labelOffsets.get(club.id) ?? [0, 0];
      return [{
        id: club.id,
        x: point.x,
        y: point.y,
        width: element.offsetWidth,
        height: element.offsetHeight,
        preferredX,
        preferredY,
        selected: club.id === this.selectedClub()?.id,
      }];
    });
    const isFood = this.selectedMapCategory() === 'gastronomy';
    const positions = layoutMapLabels(labels, size.x, size.y, isFood ? 14 : 4, false, isFood ? 34 : 40);
    for (const label of labels) {
      const marker = this.markers.get(label.id);
      const element = marker?.getElement()?.querySelector<HTMLElement>('.club-map-label');
      if (!marker || !element) continue;
      const position = positions.get(label.id);
      element.style.visibility = position ? '' : 'hidden';
      const connector = this.mapConnectors.get(label.id);
      if (!position && connector) {
        connector.removeFrom(map);
        this.mapConnectors.delete(label.id);
      }
      if (position) {
        element.style.setProperty('--label-x', `${position[0]}px`);
        element.style.setProperty('--label-y', `${position[1]}px`);
        if (this.leaflet) {
          const end = map.containerPointToLatLng([label.x + position[0], label.y + position[1]]);
          const points: Leaflet.LatLngExpression[] = [marker.getLatLng(), end];
          const color = isFood ? '#ffd16e' : this.selectedMapCategory() === 'other' ? '#38bdf8' : this.clubsWithEventsToday().has(label.id) ? '#4ade80' : '#f87171';
          if (connector) {
            connector.setLatLngs(points);
            connector.setStyle({ color });
          } else {
            this.mapConnectors.set(label.id, this.leaflet.polyline(points, {
              color,
              weight: 1.5,
              opacity: isFood ? 1 : 0.65,
              interactive: false,
            }).addTo(map));
          }
        }
      }
    }
  };
}
