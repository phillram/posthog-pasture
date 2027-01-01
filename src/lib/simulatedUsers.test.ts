import { describe, expect, it } from "vitest";
import { buildPersonProps } from "./simulatedUsers";

describe("buildPersonProps", () => {
  it.each([
    ["casual", "free"],
    ["power_user", "pro"],
    ["enterprise", "enterprise"],
  ] as const)("gives the %s preset the %s plan", (preset, plan) => {
    expect(buildPersonProps(preset, "pasture_test_001").plan).toBe(plan);
  });

  it("only gives the enterprise preset a seat count", () => {
    expect(buildPersonProps("enterprise", "u").seats).toEqual(expect.any(Number));
    expect(buildPersonProps("casual", "u").seats).toBeUndefined();
  });

  it("dates the signup in the past so trends do not start in the future", () => {
    for (let i = 0; i < 200; i++) {
      const props = buildPersonProps("casual", "u");
      expect(Date.parse(props.signup_date as string)).toBeLessThanOrEqual(Date.now());
    }
  });

  it("tags every simulated person so they can be filtered out in PostHog", () => {
    expect(buildPersonProps("casual", "u").pasture_simulated).toBe(true);
  });
});
