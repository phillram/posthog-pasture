import { describe, expect, it } from "vitest";
import { FLOWS, findFlow } from "./journeys";

describe("findFlow", () => {
  it("finds every flow in the catalog by id", () => {
    for (const flow of FLOWS) {
      expect(findFlow(flow.id)).toBe(flow);
    }
  });

  it("returns undefined for an unknown id", () => {
    expect(findFlow("no_such_flow")).toBeUndefined();
  });
});

describe("FLOWS", () => {
  it("has no duplicate ids, so round-robin assignment stays even", () => {
    const ids = FLOWS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("names every custom event with the pasture_ prefix", () => {
    const custom = FLOWS.flatMap((f) => f.steps.map((s) => s.event)).filter((e) => !e.startsWith("$"));
    expect(custom.every((e) => e.startsWith("pasture_"))).toBe(true);
  });
});
