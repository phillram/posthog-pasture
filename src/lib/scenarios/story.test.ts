import { describe, expect, it } from "vitest";
import { liveBugs } from "./errors";
import { defaultOptions, findScenario } from "./index";
import { DAY_MS } from "./people";
import { incidentOn, recentIncident, releaseAt, type IncidentKind } from "./story";
import type { ScenarioOutput } from "./types";

const FIRST_DAY = Date.UTC(2027, 0, 5) / DAY_MS;
const JOB_HOUR = 15.5 * 3_600_000;

/** When the daily job runs on the first day with this kind of incident. */
function jobDuring(kind: IncidentKind): number {
  let day = FIRST_DAY;
  while (incidentOn(day)?.kind !== kind) day++;
  return day * DAY_MS + JOB_HOUR;
}

function build(id: string, now: number, users = 200): ScenarioOutput {
  const scenario = findScenario(id)!;
  return scenario.build({
    now, timingMode: "1d", options: defaultOptions(scenario), siteUrl: "https://shop.test", tags: {},
    users: Array.from({ length: users }, (_, i) => ({ distinctId: `u${i}`, personProps: {}, flags: {} })),
    remote: { surveys: [], earlyAccessFeatures: [], supportToken: "token" },
  });
}

describe("incidents", () => {
  it("happen on some days, and are over before the daily job", () => {
    const incidents = Array.from({ length: 365 }, (_, i) => incidentOn(FIRST_DAY + i)).filter((i) => i !== null);
    expect(incidents.length).toBeGreaterThan(12);
    expect(incidents.length).toBeLessThan(45);
    for (const incident of incidents) {
      expect(recentIncident(Math.floor(incident.from / DAY_MS) * DAY_MS + JOB_HOUR, "1d")).toEqual(incident);
    }
  });

  it.each([["payments", "PaymentGatewayError"], ["database", "PoolTimeoutError"]] as const)("throw %s errors only while they last", (kind, type) => {
    const now = jobDuring(kind);
    const { from, to } = recentIncident(now, "1d")!;
    const thrown = build("errors", now).events.filter((e) => JSON.stringify(e.properties.$exception_list ?? "").includes(type));
    expect(thrown.length).toBeGreaterThan(50);
    for (const e of thrown) {
      expect(Date.parse(e.timestamp)).toBeGreaterThan(from - 30 * 60_000);
      expect(Date.parse(e.timestamp)).toBeLessThanOrEqual(to);
    }
  });

  it("reach logs, tickets and AI chats on the same day", () => {
    // With 200 people, chance alone failed this about once in 80 runs.
    const failures = (id: string, now: number) => JSON.stringify(build(id, now, 1_000)).match(/"ERROR"|payment_failed|"\$ai_is_error":true/g)?.length ?? 0;
    for (const [id, kind] of [["telemetry", "database"], ["support", "payments"], ["ai", "ai_provider"]] as const) {
      let quiet = jobDuring(kind);
      while (recentIncident(quiet, "1d")) quiet += DAY_MS;
      expect(failures(id, jobDuring(kind)), id).toBeGreaterThan(failures(id, quiet) * 1.4 + 10);
    }
  });
});

describe("releases", () => {
  it("bring a bug that starts after the release and gets fixed", () => {
    const { at } = releaseAt(Date.UTC(2027, 2, 1));
    const types = (now: number) => liveBugs(now).map((b) => b.crash.type);
    const [added] = types(at + 6 * 3_600_000).filter((type) => !types(at).includes(type));
    expect(added).toBeTruthy();
    expect(types(at + 21 * DAY_MS)).not.toContain(added);

    const seen = build("errors", at + 6 * 3_600_000).events.filter((e) => JSON.stringify(e.properties.$exception_list ?? "").includes(`"${added}"`));
    expect(seen.length).toBeGreaterThan(0);
    for (const e of seen) expect(Date.parse(e.timestamp)).toBeGreaterThan(at);
  });

  it("are announced once, however often the job runs that day", () => {
    const { at } = releaseAt(Date.UTC(2027, 2, 1));
    const deploys = [at + 5 * 3_600_000, at + 6 * 3_600_000, at + 2 * DAY_MS].flatMap((now) => build("errors", now).events.filter((e) => e.event === "pasture_release_deployed"));
    expect(deploys).toHaveLength(2);
    expect(deploys[0].uuid).toBe(deploys[1].uuid);
  });
});
