import { describe, expect, it } from "vitest";
import { gatherCrowd } from "./crowd";
import { SCENARIOS, dailyUsers, defaultOptions, findScenario } from "./index";
import { DAY_MS, companyOf, regularsOn } from "./people";
import type { Scenario, SimUser } from "./types";

const NOW = Date.UTC(2027, 1, 16, 15, 20);
const daily = (id: string, now = NOW) => {
  const scenario = findScenario(id)!;
  return gatherCrowd(scenario, { count: dailyUsers(scenario, now), now, timingMode: "1d", source: "cron" });
};
const ids = (users: SimUser[]) => users.map((u) => u.distinctId);

function run(scenario: Scenario, users: SimUser[], now = NOW) {
  return scenario.build({
    now, timingMode: "1d", users, options: { ...defaultOptions(scenario), ...scenario.daily.options },
    remote: { surveys: [], earlyAccessFeatures: [{ name: "Beta", flagKey: "beta", stage: "beta" }], supportToken: null }, siteUrl: "https://shop.test", tags: {},
  }).events;
}

describe("gatherCrowd", () => {
  it.each(SCENARIOS.map((s) => s.id))("gives %s the number of people asked for, each once", (id) => {
    const people = ids(daily(id));
    expect(people).toHaveLength(dailyUsers(findScenario(id)!, NOW));
    expect(new Set(people).size).toBe(people.length);
  });

  it("only sends regulars who come back that day anyway, so other tours don't change retention", () => {
    const visiting = new Set(ids(regularsOn(NOW)));
    for (const { id, returning } of SCENARIOS.filter((s) => s.returning?.from === "regulars")) {
      const regulars = daily(id).filter((u) => u.returning);
      expect(regulars.length, `${id} ${returning!.pct}%`).toBeGreaterThan(0);
      for (const user of regulars) expect(visiting.has(user.distinctId)).toBe(true);
    }
  });

  it("puts the same person in several tours on one day", () => {
    const [tickets, errors, chats] = ["support", "errors", "ai"].map((id) => ids(daily(id).filter((u) => u.returning)));
    expect(tickets.length).toBeGreaterThan(0);
    for (const person of tickets) expect(errors.includes(person) && chats.includes(person)).toBe(true);
  });

  it("only brings back experiment visitors who came before, in the daily job", () => {
    const experiments = findScenario("experiments")!;
    const today = Math.floor(NOW / DAY_MS);
    const before = new Set(Array.from({ length: 14 }, (_, i) => ids(daily("experiments", NOW - (i + 1) * DAY_MS))).flat());
    const back = ids(daily("experiments")).filter((id) => !id.startsWith(`pasture_visitor_${today}_`));
    expect(back.length).toBeGreaterThan(100);
    for (const id of back) expect(before.has(id), id).toBe(true);
    expect(gatherCrowd(experiments, { count: 50, now: NOW, timingMode: "1d", source: "tour" }).some((u) => u.returning)).toBe(false);
  });
});

describe("people who come back", () => {
  const known = regularsOn(NOW).slice(0, 40);

  it("never sign up twice", () => {
    const people = new Set(ids(daily("journeys").filter((u) => u.returning)));
    const signups = run(findScenario("journeys")!, daily("journeys")).filter((e) => e.event === "pasture_signup");
    expect(signups.length).toBeGreaterThan(0);
    expect(signups.some((e) => people.has(e.distinct_id))).toBe(false);
  });

  it("keep their experiment, profile and company from one day to the next", () => {
    const flags = { a: "control", b: "test", c: "test" };
    const users = known.map((u) => ({ ...u, flags }));
    const picture = (id: string, now: number, order: SimUser[]) =>
      Object.fromEntries(run(findScenario(id)!, order, now).flatMap((e) => {
        if (e.event === "$identify") return [[`${e.distinct_id}:profile`, e.properties.$set]];
        if (e.event === "$feature_flag_called") return [[`${e.distinct_id}:flag`, e.properties.$feature_flag]];
        return [];
      }));
    for (const id of ["experiments", "journeys"]) {
      expect(picture(id, NOW + DAY_MS, [...users].reverse())[`${users[0].distinctId}:profile`]).toEqual(picture(id, NOW, users)[`${users[0].distinctId}:profile`]);
    }
    const flagsOnly = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).filter(([k]) => k.endsWith(":flag")));
    expect(flagsOnly(picture("experiments", NOW + DAY_MS, [...users].reverse()))).toEqual(flagsOnly(picture("experiments", NOW, users)));
    for (const e of run(findScenario("accounts")!, known).filter((e) => e.event === "pasture_user_logged_in")) {
      expect(e.properties.$groups).toEqual({ company: companyOf(e.distinct_id).key });
    }
  });
});
