// Shared building blocks for any feature that needs to create simulated
// PostHog users (Experiments, Journeys, future ones). The point of keeping
// this in one place is that every simulated user looks the same in PostHog
// regardless of which page generated them — same username scheme, same
// profile shape, same country pool.

import { posthogAppUrl } from "./posthogApp";
import { pick, randInt } from "./random";

// ── Person profile presets ───────────────────────────────────────────────────

export type ProfilePreset = "casual" | "power_user" | "enterprise";

const PROFILE_PRESET_IDS: ProfilePreset[] = ["casual", "power_user", "enterprise"];

const COUNTRIES = ["US", "GB", "DE", "FR", "JP", "AU", "CA", "BR", "IN", "ZA"];

/** Random preset — used when a feature doesn't expose a preset selector. */
export function randomProfilePreset(): ProfilePreset {
  return pick(PROFILE_PRESET_IDS);
}

/**
 * Full persona for a simulated user — name, email, country, signup date,
 * plan-tier-specific fields. Use this for every simulated user so PostHog
 * sees a consistent shape across features.
 */
export function buildPersonProps(
  preset: ProfilePreset,
  username: string,
  now = Date.now()
): Record<string, unknown> {
  const country = pick(COUNTRIES);
  const signupDate = new Date(now - randInt(1, 365) * 86_400_000).toISOString();
  const base = {
    name: username,
    email: `${username}@pasture.test`,
    country,
    signup_date: signupDate,
    pasture_simulated: true,
  };
  if (preset === "casual") {
    return { ...base, plan: "free", monthly_sessions: randInt(1, 5) };
  }
  if (preset === "power_user") {
    return { ...base, plan: "pro", monthly_sessions: randInt(20, 49) };
  }
  return {
    ...base,
    plan: "enterprise",
    monthly_sessions: randInt(50, 149),
    seats: randInt(10, 59),
  };
}

// ── Finding simulated people ─────────────────────────────────────────────────

/**
 * Deep link to the PostHog person list, filtered to the people tours created.
 * Every one of them carries `pasture_tour`, so this is how to find and remove
 * the data a run generated.
 */
export function simulatedPersonsUrl(apiHost: string): string {
  const filter = {
    properties: [{ key: "pasture_tour", value: ["true"], operator: "exact", type: "person" }],
  };
  return `${posthogAppUrl(apiHost)}/persons?filters=${encodeURIComponent(JSON.stringify(filter))}`;
}

// ── Feature flag properties ──────────────────────────────────────────────────

/** `$feature/<key>` is what experiment analysis reads on a conversion event. */
export function flagAttributionProps(flags: Record<string, boolean | string>): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flags)) props[`$feature/${key}`] = value;
  return props;
}
