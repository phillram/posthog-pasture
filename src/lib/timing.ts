// When each simulated event happened. Every tour spreads people's sessions over
// a past window, with gaps like the ones a person leaves between clicks.
//
// PostHog rewrites timestamps that are too far in the future to the time they
// arrived, which would turn a spread-out run into one spike. So everything here
// ends at or before `now`. That needs the event count before the gaps are
// picked, which is why a whole session is planned at once.

import { random } from "./random";
import { busyMoment } from "./traffic";

export type TimingMode = "burst" | "1h" | "1d" | "5d" | "10d" | "15d" | "30d";

export interface TimingModeMeta {
  id: TimingMode;
  label: string;
  description: string;
}

export const TIMING_MODES: TimingModeMeta[] = [
  {
    id: "burst",
    label: "Burst",
    description: "All events fire close to now (uniform 50ms gaps).",
  },
  {
    id: "1h",
    label: "Past hour",
    description: "Everyone visits within the past hour.",
  },
  {
    id: "1d",
    label: "Past day",
    description: "Visits are spread over the past 24 hours, mostly in each person's daytime.",
  },
  {
    id: "5d",
    label: "Past 5 days",
    description: "Visits are spread over the past 5 days, with busy and quiet days.",
  },
  {
    id: "10d",
    label: "Past 10 days",
    description: "Visits are spread over the past 10 days, with busy and quiet days.",
  },
  {
    id: "15d",
    label: "Past 15 days",
    description: "Visits are spread over the past 15 days, with busy and quiet days.",
  },
  {
    id: "30d",
    label: "Past 30 days",
    description: "Visits are spread over the past 30 days, with busy and quiet days.",
  },
];

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How far back session start times go. */
export const SPREAD: Record<TimingMode, number> = {
  burst: 0,
  "1h": HOUR,
  "1d": DAY,
  "5d": 5 * DAY,
  "10d": 10 * DAY,
  "15d": 15 * DAY,
  "30d": 30 * DAY,
};

const BURST_GAP = 50;
/** PostHog ends a session after 30 quiet minutes, so no gap gets close to that. */
const LONGEST_GAP = 5 * MINUTE;
const LONGEST_SESSION = 40 * MINUTE;

/** Time until a person's next action. Usually about 16 seconds, sometimes minutes. */
function humanGap(): number {
  const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return Math.min(LONGEST_GAP, Math.round(16 * SECOND * Math.exp(0.9 * normal)));
}

/** Time until something the page sends by itself. */
function automaticGap(): number {
  return 100 + Math.floor(random() * 900);
}

export interface SessionPlan {
  /** Where the person is, so they visit in their own daytime. */
  timeZone?: string;
  /** Whether event `i` follows the one before it without the person doing anything. */
  isAutomatic?: (i: number) => boolean;
  /** Longest the session may run. */
  maxMs?: number;
}

/**
 * Timestamps for one simulated user's whole session, in ascending order, each
 * at or before `now`.
 *
 * @param now        Reference time in ms.
 * @param mode       Spread mode the person picked.
 * @param userIndex  Position of this user in the run. Staggers burst mode.
 * @param eventCount How many events this user emits.
 */
export function planSessionTimestamps(
  now: number,
  mode: TimingMode,
  userIndex: number,
  eventCount: number,
  { timeZone = "UTC", isAutomatic = () => false, maxMs = LONGEST_SESSION }: SessionPlan = {}
): string[] {
  if (eventCount <= 0) return [];
  const spread = SPREAD[mode];

  if (spread === 0) {
    // One second between users, all in the recent past.
    const start = now - userIndex * SECOND - (eventCount - 1) * BURST_GAP;
    return Array.from({ length: eventCount }, (_, i) => new Date(start + i * BURST_GAP).toISOString());
  }

  const offsets = [0];
  for (let i = 1; i < eventCount; i++) offsets.push(offsets[i - 1] + (isAutomatic(i) ? automaticGap() : humanGap()));
  const length = offsets[eventCount - 1];
  const scale = Math.min(1, maxMs / Math.max(1, length));

  const latestStart = now - Math.ceil(length * scale);
  const earliestStart = now - spread;
  const start = spread > HOUR
    ? busyMoment(earliestStart, latestStart, timeZone)
    : earliestStart + Math.floor(random() * (latestStart - earliestStart + 1));
  return offsets.map((offset) => new Date(start + Math.floor(offset * scale)).toISOString());
}
