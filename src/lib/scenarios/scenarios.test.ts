import { describe, expect, it } from "vitest";
import { uuidv7 } from "../random";
import { findProduct } from "../shopCatalog";
import { warehouseRows } from "../warehouse";
import { SCENARIOS, dailyUsers, defaultOptions, findScenario } from "./index";
import type { RemoteConfig, Scenario, ScenarioContext, SimUser } from "./types";

const NOW = Date.UTC(2026, 5, 15, 12);
const DAY_MS = 86_400_000;

const REMOTE: RemoteConfig = {
  surveys: [
    { id: "s1", name: "NPS", type: "popover", start_date: "2026-01-01", end_date: null, questions: [{ id: "q1", type: "rating", question: "Score?", scale: 10 }, { type: "open", question: "Why?" }] },
    { id: "ended", name: "Old", type: "popover", start_date: "2026-01-01", end_date: "2026-02-01", questions: [] },
  ],
  earlyAccessFeatures: [{ name: "Beta", flagKey: "beta", stage: "beta" }],
  supportToken: "support-token",
};

function context(scenario: Scenario, overrides: Partial<ScenarioContext> = {}): ScenarioContext {
  return {
    now: NOW,
    timingMode: "1d",
    users: Array.from({ length: 40 }, (_, i) => ({ distinctId: `user_${i}`, personProps: { name: `user_${i}` }, flags: { exp: i % 2 ? "test" : "control", plain: true } })),
    options: defaultOptions(scenario),
    remote: REMOTE,
    siteUrl: "https://shop.test",
    tags: { pasture_tour_id: scenario.id },
    ...overrides,
  };
}

function build(id: string, overrides: Partial<ScenarioContext> = {}) {
  const scenario = findScenario(id)!;
  return scenario.build(context(scenario, overrides));
}

describe.each(SCENARIOS.map((s) => [s.id, s] as const))("%s", (_, scenario) => {
  const output = scenario.build(context(scenario));

  it("produces data, tagged with its tour and never dated in the future", () => {
    expect(output.skipped).toBeUndefined();
    expect(output.events.length + (output.otlp?.counts.logs ?? 0)).toBeGreaterThan(0);
    for (const event of output.events) {
      expect(event.properties.pasture_tour_id).toBe(scenario.id);
      expect(Date.parse(event.timestamp)).toBeLessThanOrEqual(NOW);
    }
  });

  it("names the SDK on every session event, with a version only for the web SDK", () => {
    for (const { properties } of output.events.filter((e) => e.properties.$session_id)) {
      expect(properties.$lib).toBeTypeOf("string");
      expect("$lib_version" in properties).toBe(properties.$lib === "web");
    }
  });

  it("links every $identify to an earlier anonymous ID, or PostHog leaves the person unidentified", () => {
    for (const { distinct_id, properties } of output.events.filter((e) => e.event === "$identify")) {
      expect(properties.$anon_distinct_id).toBeTypeOf("string");
      expect(properties.$anon_distinct_id).not.toBe(distinct_id);
    }
  });

  it("gives each session a v7 ID stamped with its first event, or PostHog builds no session", () => {
    const firstEvent = new Map<string, number>();
    for (const event of output.events) {
      const id = event.properties.$session_id as string | undefined;
      if (id && !firstEvent.has(id)) firstEvent.set(id, Date.parse(event.timestamp));
    }
    for (const [id, startedAt] of firstEvent) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(parseInt(id.replaceAll("-", "").slice(0, 12), 16)).toBe(startedAt);
    }
  });
});

describe("uuidv7", () => {
  it("never repeats for the same time", () => {
    expect(new Set(Array.from({ length: 500 }, () => uuidv7(NOW))).size).toBe(500);
  });
});

describe("scenarios that depend on the project", () => {
  const empty: RemoteConfig = { surveys: [REMOTE.surveys[1]], earlyAccessFeatures: [], supportToken: null };

  it.each(["surveys", "early-access", "support"])("%s sends nothing when the project has nothing live", (id) => {
    const output = build(id, { remote: empty });
    expect(output.events).toEqual([]);
    expect(output.skipped).toBeTruthy();
  });

  it("keys survey answers the way PostHog reads them, on running surveys only", () => {
    const { events } = build("surveys", { options: { responsePct: 100, happyPct: 100 } });
    const sent = events.filter((e) => e.event === "survey sent");
    expect(sent).toHaveLength(40);
    for (const { properties } of sent) {
      expect(properties.$survey_id).toBe("s1");
      expect(properties.$survey_response_q1).toBeGreaterThan(5);
      expect(properties.$survey_response_1).toBeTypeOf("string");
    }
  });

  it("skips experiments when no flag has variants", () => {
    const users = [{ distinctId: "u", personProps: {}, flags: { plain: true } }];
    expect(build("experiments", { users }).skipped).toBeTruthy();
  });
});

describe("support", () => {
  it("ties each ticket to the person and visit that opened it", () => {
    const { events, support } = build("support", { options: { followUpPct: 0 } });
    expect(support!.tickets).toHaveLength(40);
    for (const ticket of support!.tickets) {
      expect(ticket.messages).toHaveLength(1);
      expect(events.some((e) => e.distinct_id === ticket.distinctId && e.properties.$session_id === ticket.sessionId)).toBe(true);
    }
  });
});

describe("journeys", () => {
  const flagsSent = (flags: string) =>
    new Set(build("journeys", { options: { ...defaultOptions(findScenario("journeys")!), flags } }).events.filter((e) => e.event === "$feature_flag_called").map((e) => e.properties.$feature_flag));

  it.each([
    ["*all", ["exp", "plain"]],
    ["*simple", ["plain"]],
    ["*none", []],
    ["exp", ["exp"]],
  ])("with flag choice %s, calls %j", (choice, expected) => {
    expect([...flagsSent(choice)].sort()).toEqual(expected);
  });

  it("splits people evenly across the journeys picked", () => {
    const { events } = build("journeys", { options: { flows: ["shopper", "support_ticket"], profile: "casual", flags: "*none" } });
    const people = (flow: string) => new Set(events.filter((e) => e.properties.pasture_journey_flow === flow).map((e) => e.distinct_id)).size;
    expect([people("shopper"), people("support_ticket")]).toEqual([20, 20]);
  });
});

describe("experiments", () => {
  const options = (overrides: Record<string, string | number>) => ({ ...defaultOptions(findScenario("experiments")!), ...overrides });

  it("with one flag picked, converts control at the baseline and the test variant at the lift", () => {
    const { events, tables } = build("experiments", { options: options({ flag: "exp", goal: "pasture_signup", baselinePct: 50, liftPct: 100 }) });
    const conversions = events.filter((e) => e.event === "pasture_signup");
    const testUsers = conversions.filter((e) => e.properties["$feature/exp"] === "test");
    expect(testUsers).toHaveLength(20);
    expect(conversions.length - testUsers.length).toBeLessThan(20);
    expect(tables![0].rows.map((row) => row.slice(0, 3))).toEqual([["exp", "control", 20], ["exp", "test", 20]]);
  });

  it("doesn't call a test variant control when it's the only one anyone got", () => {
    const users: SimUser[] = [{ distinctId: "a", personProps: {}, flags: { exp: "test" } }];
    const { tables } = build("experiments", { users, options: options({ flag: "exp" }) });
    expect(tables![0].rows[0].at(-1)).toBe("–");
  });

  it("keeps people the flag is off for, as their own group", () => {
    const users: SimUser[] = [{ distinctId: "on", personProps: {}, flags: { exp: "test" } }, { distinctId: "off", personProps: {}, flags: {} }];
    const { events } = build("experiments", { users, options: options({ flag: "exp" }) });
    const exposure = events.find((e) => e.event === "$feature_flag_called" && e.distinct_id === "off");
    expect(exposure?.properties.$feature_flag_response).toBe(false);
  });

  it("puts each person in one experiment, and splits people evenly", () => {
    const users = Array.from({ length: 40 }, (_, i) => ({ distinctId: `u${i}`, personProps: {}, flags: { a: "control", b: "test", plain: true } }));
    const { events } = build("experiments", { users });
    const exposures = events.filter((e) => e.event === "$feature_flag_called").map((e) => e.properties.$feature_flag);
    expect(exposures).toHaveLength(40);
    expect(exposures.filter((key) => key === "a")).toHaveLength(20);
    for (const { event, properties } of events) {
      expect(Object.keys(properties).filter((k) => k.startsWith("$feature/")), event).toHaveLength(1);
    }
  });
});

describe("web analytics", () => {
  const people = (loggedInPct: number) => {
    const { events } = build("web-analytics", { options: { ...defaultOptions(findScenario("web-analytics")!), loggedInPct } });
    return { withPerson: events.filter((e) => e.properties.$process_person_profile !== false).length, identified: events.filter((e) => e.event === "$identify").length };
  };

  it("makes no person for anonymous visitors, and one for each logged-in visitor", () => {
    expect(people(0)).toEqual({ withPerson: 0, identified: 0 });
    expect(people(100).identified).toBe(40);
  });

  it("keeps one-page visits under the 10 seconds PostHog counts as a bounce, and others over it", () => {
    const length = (bouncePct: number) => {
      const { events } = build("web-analytics", { options: { ...defaultOptions(findScenario("web-analytics")!), bouncePct } });
      const byVisit = Map.groupBy(events, (e) => e.properties.$session_id);
      return [...byVisit.values()].map((visit) => (Date.parse(visit.at(-1)!.timestamp) - Date.parse(visit[0].timestamp)) / 1000);
    };
    expect(Math.max(...length(100))).toBeLessThan(10);
    expect(length(0).filter((s) => s >= 10).length).toBeGreaterThan(35);
  });

  it("reports time on page that matches the timestamps", () => {
    const { events } = build("web-analytics");
    for (const visit of Map.groupBy(events, (e) => e.properties.$session_id).values()) {
      const pages = visit.filter((e) => e.event === "$pageview" || e.event === "$pageleave");
      pages.slice(1).forEach((e, i) => {
        expect(e.properties.$prev_pageview_duration).toBe((Date.parse(e.timestamp) - Date.parse(pages[i].timestamp)) / 1000);
      });
    }
  });
});

describe("daily size", () => {
  const SUNDAY = Date.UTC(2026, 5, 14, 23, 59);
  const TUESDAY = SUNDAY + 2 * DAY_MS;

  it("sends fewer people at the weekend", () => {
    const web = findScenario("web-analytics")!;
    expect(dailyUsers(web, SUNDAY)).toBeLessThan(dailyUsers(web, TUESDAY));
  });

  it("leaves tours alone whose people have to match the warehouse, or that notify a team", () => {
    expect(["retention", "support"].map((id) => dailyUsers(findScenario(id)!, SUNDAY))).toEqual([400, 4]);
  });

  it("never passes a tour's own limit", () => {
    const scenario = { ...findScenario("experiments")!, maxUsers: 100 };
    expect(dailyUsers(scenario, TUESDAY)).toBe(100);
  });
});

describe("retention", () => {
  it("brings the same people back on a later day", () => {
    // Visits are random, so a small group can have nobody return by chance.
    const users = Array.from({ length: 400 }, (_, i) => ({ distinctId: `u${i}`, personProps: {}, flags: {} }));
    const people = (now: number) => new Set(build("retention", { now, users, options: { days: 1 } }).events.map((e) => e.distinct_id));
    const today = people(NOW);
    const tomorrow = people(NOW + 86_400_000);
    expect([...today].some((id) => tomorrow.has(id))).toBe(true);
  });

  it("gives a returning person the same anonymous ID every day", () => {
    const users = Array.from({ length: 400 }, (_, i) => ({ distinctId: `u${i}`, personProps: {}, flags: {} }));
    const ids = new Map<string, Set<unknown>>();
    for (const now of [NOW, NOW + 86_400_000]) {
      for (const e of build("retention", { now, users, options: { days: 1 } }).events) {
        if (e.event === "$identify") ids.set(e.distinct_id, (ids.get(e.distinct_id) ?? new Set()).add(e.properties.$anon_distinct_id));
      }
    }
    expect([...ids.values()].every((anonIds) => anonIds.size === 1)).toBe(true);
  });
});

describe("shop purchases", () => {
  const users = Array.from({ length: 200 }, (_, i) => ({ distinctId: `u${i}`, personProps: {}, flags: { exp: i % 2 ? "test" : "control" } }));

  it.each(["journeys", "experiments", "mobile", "retention"])("in %s are of products the shop sells, at its prices", (id) => {
    const scenario = findScenario(id)!;
    const sold = build(id, { users, options: { ...defaultOptions(scenario), days: 1 } }).events.filter((e) => e.event === "pasture_purchase");
    expect(sold.length).toBeGreaterThan(5);
    for (const { properties } of sold) {
      const product = findProduct(String(properties.item));
      expect(properties.price).toBeCloseTo(product!.price * Number(properties.items), 2);
      expect(properties.$revenue).toBe(properties.price);
    }
  });

  it.each(["journeys", "experiments"])("in %s are of the product that person looked at and put in the cart", (id) => {
    const { events } = build(id, { users });
    const buyers = new Set(events.filter((e) => e.event === "pasture_purchase").map((e) => e.distinct_id));
    expect(buyers.size).toBeGreaterThan(0);
    for (const buyer of buyers) {
      const about = (name: string, key: string) => events.filter((e) => e.distinct_id === buyer && e.event === name).map((e) => e.properties[key]);
      const [item] = about("pasture_purchase", "item");
      expect([about("pasture_product_viewed", "sku"), about("pasture_add_to_cart", "sku")]).toEqual([[item], [item]]);
    }
  });
});

describe("purchases from warehouse orders", () => {
  const run = (now: number, days = 1) =>
    build("retention", { now, options: { days } }).events.filter((e) => e.event === "pasture_purchase");

  it("sends each finished day's orders once, with the warehouse's ID, person, amount and time", () => {
    const today = Math.floor(NOW / DAY_MS) * DAY_MS;
    const orders = warehouseRows("orders", NOW).filter((o) => Date.parse(o.created_at) >= today - 3 * DAY_MS && Date.parse(o.created_at) < today);
    const sent = run(NOW, 3).map((e) => [e.properties.order_id, e.distinct_id, e.properties.$revenue, e.timestamp]);
    expect(orders.length).toBeGreaterThan(0);
    expect(sent.sort()).toEqual(orders.map((o) => [o.id, o.customer_id, o.amount, o.created_at]).sort());
  });

  it("misses and repeats nothing when the daily job starts late", () => {
    const ids = [NOW, NOW + DAY_MS + 5 * 3_600_000].flatMap((now) => run(now).map((e) => e.properties.order_id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(run(NOW + DAY_MS, 2).map((e) => e.properties.order_id).sort());
  });

  it("gives an order the same event ID on every run, so PostHog can merge repeats", () => {
    const ids = run(NOW, 3).map((e) => e.uuid);
    expect(ids).toEqual(run(NOW, 3).map((e) => e.uuid));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("identity", () => {
  it("moves a visitor from the anonymous ID to the account when they sign up", () => {
    const { events } = build("identity", { options: { signupPct: 100 }, users: [{ distinctId: "account", personProps: {}, flags: {} }] });
    const at = events.findIndex((e) => e.event === "$identify");
    const anonId = events[at].properties.$anon_distinct_id;
    expect(at).toBeGreaterThan(0);
    expect(events.slice(0, at).every((e) => e.distinct_id === anonId)).toBe(true);
    expect(events.slice(at).every((e) => e.distinct_id === "account")).toBe(true);
  });
});

describe("telemetry", () => {
  it("stays inside the 24 hours PostHog accepts, whatever timing was picked", () => {
    const { otlp } = build("telemetry", { timingMode: "30d" });
    const times = [...JSON.stringify(otlp).matchAll(/"(?:start)?[tT]imeUnixNano":"(\d+)000000"/g)].map((m) => Number(m[1]));
    expect(times.length).toBeGreaterThan(0);
    expect(Math.min(...times)).toBeGreaterThan(NOW - 86_400_000);
    expect(Math.max(...times)).toBeLessThanOrEqual(NOW);
  });
});
