import { generateUsername } from "../animalNames";
import { hashUnit, randInt } from "../random";
import { buildPersonProps, randomProfilePreset } from "../simulatedUsers";
import type { TimingMode } from "../timing";
import { DAY_MS, dailyVisitor, regularsOn } from "./people";
import type { Scenario, SimUser } from "./types";

const VISITOR_DAYS = 14;
/** Even the quietest day has this many visitors, so any of them can come back. */
const VISITORS_WHO_RETURN = 100;

interface CrowdRequest {
  count: number;
  now: number;
  timingMode: TimingMode;
  source: "tour" | "cron";
}

/** Who takes part in one run: people PostHog may already know, then new ones. */
export function gatherCrowd({ returning }: Pick<Scenario, "returning">, request: CrowdRequest): SimUser[] {
  const { count, now } = request;
  const wanted = Math.round((count * (returning?.pct ?? 0)) / 100);
  const people =
    returning?.from === "regulars" ? regulars(wanted, request)
    : returning?.from === "visitors" && request.source === "cron" ? visitors(count, wanted, now)
    : [];
  for (let i = people.length; i < count; i++) {
    const distinctId = generateUsername(i);
    people.push({ distinctId, personProps: buildPersonProps(randomProfilePreset(), distinctId, now), flags: {} });
  }
  return people;
}

/**
 * Every tour takes people from the front of the same line, so whoever opens a
 * ticket today most likely also visited, chatted and hit an error. The line's
 * order changes daily.
 */
function regulars(wanted: number, { now, timingMode }: CrowdRequest): SimUser[] {
  // Over a longer window, each regular would need a different day to visit on.
  if (!["burst", "1h", "1d"].includes(timingMode)) return [];
  const day = Math.floor(now / DAY_MS);
  const place = (user: SimUser) => hashUnit(`line:${day}:${user.distinctId}`);
  const active = regularsOn(now).sort((a, b) => place(a) - place(b));
  // Leaves some regulars who only drop in.
  return active.slice(0, Math.min(wanted, Math.ceil(active.length * 0.7)));
}

/** `back` of them came before in the past two weeks. The rest come for the first time today. */
function visitors(count: number, back: number, now: number): SimUser[] {
  const today = Math.floor(now / DAY_MS);
  const people = Array.from({ length: count - back }, (_, i) => dailyVisitor(today, i + 1));
  const seen = new Set<string>();
  // The limit on tries matters only when nearly everyone is asked back.
  for (let tries = 0; seen.size < back && tries < back * 20; tries++) {
    // The lower of two draws, so most people come back within days.
    const daysAgo = Math.min(randInt(1, VISITOR_DAYS), randInt(1, VISITOR_DAYS));
    const user = dailyVisitor(today - daysAgo, randInt(1, VISITORS_WHO_RETURN));
    if (seen.has(user.distinctId)) continue;
    seen.add(user.distinctId);
    people.push(user);
  }
  return people;
}
