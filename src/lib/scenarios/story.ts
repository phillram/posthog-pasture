import { hashUnit, random } from "../random";
import type { TimingMode } from "../timing";
import { DAY_MS, WEEK_MS } from "./people";

// What happens at the shop over time: a release every Tuesday, and now and then
// an incident. It depends only on the date, so every tour tells the same story.

const HOUR_MS = 3_600_000;
const FIRST_RELEASE = Date.UTC(2026, 11, 29, 10);

export interface Release {
  number: number;
  version: string;
  at: number;
}

export function releaseNumber(number: number): Release {
  return { number, version: `2.${number}.0`, at: FIRST_RELEASE + number * WEEK_MS };
}

/** The release that was live at `at`. */
export function releaseAt(at: number): Release {
  return releaseNumber(Math.max(0, Math.floor((at - FIRST_RELEASE) / WEEK_MS)));
}

const INCIDENTS = ["payments", "database", "ai_provider"] as const;
export type IncidentKind = (typeof INCIDENTS)[number];

export interface Incident {
  kind: IncidentKind;
  from: number;
  to: number;
}

/** The incident on a UTC day, counted from 1970. About one day in 14 has one. */
export function incidentOn(day: number): Incident | null {
  if (hashUnit(`incident:${day}`) >= 0.07) return null;
  const from = day * DAY_MS + (9 + hashUnit(`incidentAt:${day}`) * 3) * HOUR_MS;
  return {
    kind: INCIDENTS[Math.floor(hashUnit(`incidentKind:${day}`) * INCIDENTS.length)],
    from,
    to: from + (1.5 + hashUnit(`incidentLength:${day}`) * 1.5) * HOUR_MS,
  };
}

/** Today's incident, once it's over. A run over another window doesn't have one. */
export function recentIncident(now: number, timingMode: TimingMode): Incident | null {
  if (timingMode !== "1d") return null;
  const incident = incidentOn(Math.floor(now / DAY_MS));
  return incident && incident.to <= now ? incident : null;
}

/** A random moment during something, for an event that has to fall inside it. */
export function momentIn({ from, to }: { from: number; to: number }): number {
  return from + Math.floor(random() * (to - from));
}
