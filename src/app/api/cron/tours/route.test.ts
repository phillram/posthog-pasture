import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCENARIOS } from "@/lib/scenarios";
import { DAILY_RUN_HOUR } from "@/lib/scenarios/dailyRun";
import vercel from "../../../../../vercel.json";
import { GET } from "./route";

type Sent = { uuid: string; event: string; distinct_id: string; timestamp: string; properties: Record<string, unknown> };

let sent: Sent[] = [];
let paths: string[] = [];

/** Stands in for PostHog, with something live for every tour. */
function posthog(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const { pathname } = new URL(String(input));
  paths.push(pathname);
  if (pathname === "/batch/") sent.push(...JSON.parse(String(init?.body)).batch);
  if (pathname === "/flags/") {
    const even = JSON.parse(String(init?.body)).distinct_id.length % 2 === 0;
    return Promise.resolve(Response.json({ featureFlags: { exp: even ? "test" : "control", plain: true } }));
  }
  return Promise.resolve(Response.json({
    surveys: [{ id: "s1", name: "NPS", type: "popover", start_date: "2026-01-01", end_date: null, questions: [{ id: "q1", type: "rating", question: "Score?", scale: 10 }] }],
    earlyAccessFeatures: [{ name: "Beta", flagKey: "beta", stage: "beta" }],
    conversations: { enabled: true, token: "support" },
    ticket_id: "t1",
  }));
}

async function run(at: string, query = "") {
  vi.setSystemTime(new Date(at));
  [sent, paths] = [[], []];
  const response = await GET(new Request(`https://shop.test/api/cron/tours${query}`, { headers: { authorization: "Bearer secret" } }));
  return { status: response.status, body: await response.json(), events: sent, paths };
}

const repeatable = (events: Sent[]) => events.filter((e) => e.properties.pasture_tour_id !== "support");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("fetch", posthog);
  vi.stubEnv("POSTHOG_API_KEY", "phc_test");
  vi.stubEnv("CRON_SECRET", "secret");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("daily tours job", () => {
  it("sends the same events when it runs again, so PostHog keeps one copy", async () => {
    const first = await run("2027-02-16T15:04:00Z");
    expect(first.body.results.every((r: { skipped: string | null; error?: string }) => !r.skipped && !r.error)).toBe(true);
    expect(new Set(first.events.map((e) => e.properties.pasture_tour_id)).size).toBe(SCENARIOS.filter((s) => s.id !== "telemetry").length);

    const again = repeatable((await run("2027-02-17T09:30:00Z")).events);
    expect(again.length).toBeGreaterThan(3000);
    const byId = (events: Sent[]) => new Map(events.map((e) => [e.uuid, e]));
    expect(byId(again).size).toBe(again.length);
    expect(byId(again)).toEqual(byId(repeatable(first.events)));
  });

  it("sends new people and events the next day", async () => {
    const newcomers = (events: Sent[]) => events.filter((e) => e.properties.pasture_tour_id === "identity").map((e) => e.distinct_id);
    const today = (await run("2027-02-16T15:04:00Z")).events;
    const tomorrow = (await run("2027-02-17T15:04:00Z")).events;
    const seen = new Set([...today.map((e) => e.uuid), ...newcomers(today)]);
    expect([...tomorrow.map((e) => e.uuid), ...newcomers(tomorrow)].filter((id) => seen.has(id))).toEqual([]);
  });

  it("fills in a missed day the way that day's own run would have", async () => {
    const onTime = repeatable((await run("2027-02-16T15:04:00Z")).events);
    const late = await run("2027-02-20T18:00:00Z", "?date=2027-02-16");
    expect(new Set(late.events.map((e) => e.uuid))).toEqual(new Set(onTime.map((e) => e.uuid)));
    // Tickets and telemetry would show up as today's.
    expect(late.paths.filter((path) => path.startsWith("/i/v1/") || path.includes("conversations"))).toEqual([]);
  });

  it.each(["2027-03-11", "2027-01-20", "2027-02-30", "yesterday"])("sends nothing for %s, a day it can't fill", async (date) => {
    const { status, paths } = await run("2027-03-10T18:00:00Z", `?date=${date}`);
    expect(status).toBe(400);
    expect(paths).toEqual([]);
  });

  it("ends its day at the hour it's scheduled for", () => {
    expect(vercel.schedules["daily-tours"].schedule).toBe(`0 ${DAILY_RUN_HOUR} * * *`);
  });
});
