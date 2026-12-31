import { aiObservability, mcpAnalytics } from "./ai";
import { errors } from "./errors";
import { experiments } from "./experiments";
import { journeys } from "./journeys";
import { mobile } from "./mobile";
import { accounts, earlyAccess, retention, surveys } from "./product";
import { support } from "./support";
import { telemetry } from "./telemetry";
import { windowVolume } from "../traffic";
import type { OptionValue, Scenario } from "./types";
import { csp, identity, webAnalytics } from "./web";

/** Every tour, in the order the Tours page lists them. The daily cron runs them all. */
export const SCENARIOS: Scenario[] = [
  webAnalytics,
  journeys,
  retention,
  identity,
  accounts,
  mobile,
  experiments,
  earlyAccess,
  surveys,
  support,
  errors,
  telemetry,
  aiObservability,
  mcpAnalytics,
  csp,
];

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

export function defaultOptions(scenario: Scenario): Record<string, OptionValue> {
  return Object.fromEntries(scenario.options.map((o) => [o.id, o.default]));
}

/** How many people the daily job sends for a tour, for the day that ends at `now`. */
export function dailyUsers({ daily, maxUsers }: Scenario, now: number): number {
  if (daily.steady) return daily.users;
  return Math.min(maxUsers, Math.max(1, Math.round(daily.users * windowVolume(now, 86_400_000))));
}
