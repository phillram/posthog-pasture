import { hashUnit } from "./random";

// How busy the made-up shop is at a given moment. Tours and the daily job use
// this, so charts rise and fall the way they do for a real site.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Visits by local hour, from midnight. The evening peak is 1. */
const HOURS = [0.18, 0.1, 0.06, 0.05, 0.05, 0.08, 0.18, 0.36, 0.55, 0.7, 0.78, 0.8, 0.84, 0.8, 0.76, 0.74, 0.76, 0.8, 0.86, 0.94, 1, 0.92, 0.66, 0.38];
/** Visits by UTC weekday, from Sunday. */
const WEEKDAYS = [0.62, 1.02, 1.08, 1.06, 1.04, 0.94, 0.66];

const GROWTH_STARTS = Date.UTC(2027, 0, 1) / DAY_MS;

export function weekdayVolume(day: number): number {
  return WEEKDAYS[new Date(day * DAY_MS).getUTCDay()];
}

/**
 * How busy a UTC day is, counted from 1970, where 1 is an ordinary day. The
 * same day always gives the same answer, so every tour agrees on it.
 */
export function dayVolume(day: number): number {
  const noise = 0.92 + hashUnit(`volume:${day}`) * 0.16;
  // Levels off at 1.6, so the daily job never outgrows its time limit.
  const growth = 1 + 0.6 * (1 - Math.exp(-Math.max(0, day - GROWTH_STARTS) / 120));
  const spike = hashUnit(`spike:${day}`) < 0.04 ? 1.6 : 1;
  return weekdayVolume(day) * noise * growth * spike;
}

/** Average volume over the `windowMs` that ends at `now`. */
export function windowVolume(now: number, windowMs: number): number {
  const hours = Math.max(1, Math.round(windowMs / HOUR_MS));
  let total = 0;
  for (let i = 0; i < hours; i++) total += dayVolume(Math.floor((now - (i + 0.5) * HOUR_MS) / DAY_MS));
  return total / hours;
}

const hourFormats = new Map<string, Intl.DateTimeFormat>();

export function localHour(at: number, timeZone: string): number {
  let format = hourFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone });
    hourFormats.set(timeZone, format);
  }
  return Number(format.format(at));
}

/**
 * A moment in [from, to], more often in the local daytime and on busy days.
 * `random` gives a number in [0, 1) for each draw.
 */
export function busyMoment(from: number, to: number, timeZone: string, random: (draw: number) => number = Math.random): number {
  let busiest = 0;
  for (let day = Math.floor(from / DAY_MS); day <= Math.floor(to / DAY_MS); day++) busiest = Math.max(busiest, dayVolume(day));

  let at = from;
  // A window can fall entirely in someone's night, so this has to give up.
  for (let tries = 0; tries < 40; tries++) {
    at = from + Math.floor(random(tries * 2) * (to - from + 1));
    if (random(tries * 2 + 1) * busiest < HOURS[localHour(at, timeZone)] * dayVolume(Math.floor(at / DAY_MS))) break;
  }
  return at;
}
