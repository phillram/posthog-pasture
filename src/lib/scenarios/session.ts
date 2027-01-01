import posthogJs from "posthog-js/package.json";
import { chance, hashUnit, pickWeighted, randomUuid, uuidv7 } from "../random";
import { planSessionTimestamps } from "../timing";
import type { CaptureEvent, ScenarioContext, SimUser } from "./types";

type Props = Record<string, unknown>;

/** `weight` is each place's share of people. */
const PLACES = [
  { code: "US", country: "United States", city: "Chicago", region: "Illinois", continent: "NA", lat: 41.88, lon: -87.63, tz: "America/Chicago", lang: "en-US", weight: 22 },
  { code: "US", country: "United States", city: "Seattle", region: "Washington", continent: "NA", lat: 47.61, lon: -122.33, tz: "America/Los_Angeles", lang: "en-US", weight: 14 },
  { code: "GB", country: "United Kingdom", city: "Manchester", region: "England", continent: "EU", lat: 53.48, lon: -2.24, tz: "Europe/London", lang: "en-GB", weight: 14 },
  { code: "DE", country: "Germany", city: "Berlin", region: "Berlin", continent: "EU", lat: 52.52, lon: 13.4, tz: "Europe/Berlin", lang: "de-DE", weight: 10 },
  { code: "FR", country: "France", city: "Lyon", region: "Auvergne-Rhône-Alpes", continent: "EU", lat: 45.76, lon: 4.84, tz: "Europe/Paris", lang: "fr-FR", weight: 8 },
  { code: "JP", country: "Japan", city: "Osaka", region: "Osaka", continent: "AS", lat: 34.69, lon: 135.5, tz: "Asia/Tokyo", lang: "ja-JP", weight: 3 },
  { code: "AU", country: "Australia", city: "Melbourne", region: "Victoria", continent: "OC", lat: -37.81, lon: 144.96, tz: "Australia/Melbourne", lang: "en-AU", weight: 6 },
  { code: "CA", country: "Canada", city: "Toronto", region: "Ontario", continent: "NA", lat: 43.65, lon: -79.38, tz: "America/Toronto", lang: "en-CA", weight: 8 },
  { code: "BR", country: "Brazil", city: "São Paulo", region: "São Paulo", continent: "SA", lat: -23.55, lon: -46.63, tz: "America/Sao_Paulo", lang: "pt-BR", weight: 6 },
  { code: "IN", country: "India", city: "Bengaluru", region: "Karnataka", continent: "AS", lat: 12.97, lon: 77.59, tz: "Asia/Kolkata", lang: "en-IN", weight: 7 },
  { code: "ZA", country: "South Africa", city: "Cape Town", region: "Western Cape", continent: "AF", lat: -33.92, lon: 18.42, tz: "Africa/Johannesburg", lang: "en-ZA", weight: 2 },
] as const;

const DEVICES: readonly (readonly [Props, number])[] = [
  [{ $browser: "Chrome", $browser_version: 143, $os: "Mac OS X", $os_version: "15.6", $device_type: "Desktop", $viewport_width: 1440, $viewport_height: 820, $screen_width: 1440, $screen_height: 900 }, 30],
  [{ $browser: "Chrome", $browser_version: 143, $os: "Windows", $os_version: "11", $device_type: "Desktop", $viewport_width: 1920, $viewport_height: 970, $screen_width: 1920, $screen_height: 1080 }, 24],
  [{ $browser: "Firefox", $browser_version: 146, $os: "Linux", $device_type: "Desktop", $viewport_width: 1366, $viewport_height: 680, $screen_width: 1366, $screen_height: 768 }, 6],
  [{ $browser: "Microsoft Edge", $browser_version: 143, $os: "Windows", $os_version: "11", $device_type: "Desktop", $viewport_width: 1536, $viewport_height: 740, $screen_width: 1536, $screen_height: 864 }, 8],
  [{ $browser: "Mobile Safari", $browser_version: 26, $os: "iOS", $os_version: "26.1", $device: "iPhone", $device_type: "Mobile", $viewport_width: 393, $viewport_height: 660, $screen_width: 393, $screen_height: 852 }, 20],
  [{ $browser: "Chrome", $browser_version: 143, $os: "Android", $os_version: "16", $device: "Pixel 10", $device_type: "Mobile", $viewport_width: 412, $viewport_height: 760, $screen_width: 412, $screen_height: 915 }, 9],
  [{ $browser: "Safari", $browser_version: 26, $os: "iOS", $os_version: "26.1", $device: "iPad", $device_type: "Tablet", $viewport_width: 820, $viewport_height: 1060, $screen_width: 820, $screen_height: 1180 }, 3],
];

/**
 * The SDK a visitor's browser would report. The version is the installed one:
 * PostHog raises a health alert for old versions, so a fixed one would go stale.
 */
const WEB_SDK: Props = { $lib: "web", $lib_version: posthogJs.version };

function placeOf(distinctId: string): (typeof PLACES)[number] {
  const total = PLACES.reduce((sum, place) => sum + place.weight, 0);
  let roll = hashUnit(`place:${distinctId}`) * total;
  return PLACES.find((place) => (roll -= place.weight) < 0) ?? PLACES[0];
}

/** Same time zone on every visit for one person. */
export function timeZoneFor(distinctId: string): string {
  return placeOf(distinctId).tz;
}

/** Same place on every visit for one person. */
export function placeFor(distinctId: string): Props {
  const place = placeOf(distinctId);
  return {
    // Without this, PostHog replaces the location with the sending server's.
    $geoip_disable: true,
    $geoip_country_code: place.code,
    $geoip_country_name: place.country,
    $geoip_city_name: place.city,
    $geoip_subdivision_1_name: place.region,
    $geoip_continent_code: place.continent,
    $geoip_latitude: place.lat,
    $geoip_longitude: place.lon,
    $geoip_time_zone: place.tz,
    $timezone: place.tz,
    $browser_language: place.lang,
  };
}

/** The device a person usually has. One visit in five comes from another one. */
export function deviceFor({ distinctId }: SimUser): Props {
  if (chance(20)) return { ...pickWeighted(DEVICES) };
  let roll = hashUnit(`device:${distinctId}`) * DEVICES.reduce((sum, [, weight]) => sum + weight, 0);
  return { ...(DEVICES.find(([, weight]) => (roll -= weight) < 0) ?? DEVICES[0])[0] };
}

/**
 * The ID a person's browser had before they logged in. PostHog only marks a
 * person as identified when `$identify` carries one. It's the same on every
 * run, so people who come back don't collect new IDs.
 */
function deviceIdFor(distinctId: string): string {
  return `device_${distinctId}`;
}

/** Session options for a visitor who never logs in. PostHog makes no person for them. */
export function anonymousVisitor(): { anonymous: true; distinctId: string; common: Props } {
  const id = randomUuid();
  return { anonymous: true, distinctId: id, common: { $device_id: id, $process_person_profile: false } };
}

/** Events that an SDK or a server sends by itself, right after the one before. */
const AUTOMATIC = new Set([
  "$identify", "$set", "$create_alias", "$feature_flag_called", "$web_vitals", "$$heatmap", "Application Opened",
  "$ai_span", "$ai_generation", "$ai_trace", "$ai_evaluation", "$mcp_tools_list",
]);

interface SessionOptions {
  /** Added to every event in the session. */
  common?: Props;
  /** Leave out `$identify`. For someone who never logs in, spread `anonymousVisitor()` instead. */
  anonymous?: boolean;
  /** Send as this ID instead of the user's own. */
  distinctId?: string;
  /** Reference time. Defaults to the run's own. */
  now?: number;
  /** When the last event happened, if it has to be exact. */
  endAt?: number;
  /** Longest the visit may last, in ms. */
  maxMs?: number;
  index: number;
}

/**
 * Collects one user's events, then stamps them all at once.
 *
 * The timestamps need the event count, and the session ID needs the first
 * timestamp, so neither can be decided while events are still being added.
 */
export class Session {
  private drafts: { event: string; props: Props; uuid?: string }[] = [];
  private readonly common: Props;
  private readonly distinctId: string;

  constructor(
    private readonly ctx: ScenarioContext,
    private readonly user: SimUser,
    private readonly options: SessionOptions
  ) {
    this.distinctId = options.distinctId ?? user.distinctId;
    // Tours for other SDKs set their own $lib, and the web version isn't theirs.
    const sdk = (options.common?.$lib ?? "web") === "web" ? WEB_SDK : {};
    this.common = { ...sdk, ...placeFor(user.distinctId), ...options.common, ...ctx.tags };
    if (!options.anonymous) {
      this.add("$identify", { $anon_distinct_id: deviceIdFor(user.distinctId), $set: { ...user.personProps, country: placeOf(user.distinctId).code, pasture_tour: true } });
    }
  }

  add(event: string, props: Props = {}, uuid?: string): this {
    this.drafts.push({ event, props, uuid });
    return this;
  }

  build(): CaptureEvent[] {
    const { ctx, options } = this;
    let stamps = planSessionTimestamps(options.now ?? ctx.now, ctx.timingMode, options.index, this.drafts.length, {
      timeZone: timeZoneFor(this.user.distinctId),
      isAutomatic: (i) => AUTOMATIC.has(this.drafts[i].event),
      maxMs: options.maxMs,
    });
    if (stamps.length === 0) return [];
    if (options.endAt !== undefined) {
      const shift = options.endAt - Date.parse(stamps[stamps.length - 1]);
      stamps = stamps.map((stamp) => new Date(Date.parse(stamp) + shift).toISOString());
    }
    const sessionId = uuidv7(Date.parse(stamps[0]));
    return this.drafts.map(({ event, props, uuid }, i) => ({
      ...(uuid ? { uuid } : {}),
      event,
      distinct_id: this.distinctId,
      timestamp: stamps[i],
      properties: { $session_id: sessionId, $window_id: sessionId, ...this.common, ...props },
    }));
  }
}

/** The page properties posthog-js puts on every event. */
export function webProps(siteUrl: string, path: string, title: string): Props {
  return {
    $current_url: `${siteUrl}${path}`,
    $host: new URL(siteUrl).host,
    $pathname: path.split("?")[0],
    title,
  };
}
