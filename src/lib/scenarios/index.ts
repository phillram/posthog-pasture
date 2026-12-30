import { aiObservability, mcpAnalytics } from "./ai";
import { errors } from "./errors";
import { experiments } from "./experiments";
import { journeys } from "./journeys";
import { mobile } from "./mobile";
import { accounts, earlyAccess, productTours, retention, surveys } from "./product";
import { support } from "./support";
import { telemetry } from "./telemetry";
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
  productTours,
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
