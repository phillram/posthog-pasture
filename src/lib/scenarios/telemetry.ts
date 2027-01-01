import { chance, pick, pickWeighted, randInt, randomHex } from "../random";
import { busyMoment } from "../traffic";
import { timeZoneFor } from "./session";
import { recentIncident, releaseAt } from "./story";
import type { Scenario } from "./types";

const HOUR_MS = 3_600_000;
// PostHog rewrites the time on telemetry older than 24 hours.
const WINDOW_MS = 23 * HOUR_MS;

/** Longest a request takes during an incident. */
const SLOWEST_MS = 12_000;

type AttrValue = string | number | boolean;

function attrs(values: Record<string, AttrValue>) {
  return Object.entries(values).map(([key, value]) => ({
    key,
    value:
      typeof value === "string" ? { stringValue: value } : typeof value === "boolean" ? { boolValue: value } : { doubleValue: value },
  }));
}

/** OTLP wants nanoseconds as a string, because they don't fit a JS number. */
function nanos(ms: number): string {
  return `${Math.floor(ms)}000000`;
}

function resource(service: string, version: string) {
  return {
    attributes: attrs({ "service.name": service, "service.version": version, "deployment.environment": "demo", "host.name": `${service}-1`, "pasture.simulated": true }),
  };
}

const ROUTES = [
  { route: "/api/checkout", method: "POST", table: "orders", next: "payments" },
  { route: "/api/products", method: "GET", table: "products", next: "catalog" },
  { route: "/api/search", method: "GET", table: "products", next: "catalog" },
];

const SEVERITY = { DEBUG: 5, INFO: 9, WARN: 13, ERROR: 17 } as const;
type Level = keyof typeof SEVERITY;

export const telemetry: Scenario = {
  id: "telemetry",
  label: "Logs, traces and metrics",
  emoji: "📡",
  description: "Three backend services handle requests and report what happened over OpenTelemetry.",
  sends: [
    "Logs at four levels, linked to people, sessions and traces",
    "Traces that cross three services down to the database query",
    "Request counts, latency histograms and queue depth",
    "On some days, an incident with slow and failing requests",
  ],
  destinations: [
    { label: "Logs", path: "/logs" },
    { label: "Tracing", path: "/tracing" },
    { label: "Metrics", path: "/metrics" },
  ],
  options: [
    { id: "requests", type: "number", label: "Requests per user", help: "Each request makes one trace and a few log lines.", min: 1, max: 20, presets: [2, 5, 10], default: 5 },
    { id: "errorPct", type: "number", label: "Failed requests", help: "Requests that return a 500 and log an error.", min: 0, max: 100, unit: "%", presets: [0, 5, 30], default: 5 },
  ],
  defaultUsers: 30,
  maxUsers: 200,
  daily: { users: 60 },
  returning: { from: "regulars", pct: 80 },
  liveOnly: true,
  timingNote: "Telemetry covers the past day, because PostHog doesn\'t accept older logs.",
  build(ctx) {
    const { version } = releaseAt(ctx.now);
    const incident = recentIncident(ctx.now, ctx.timingMode);
    const services = ["storefront-api", "catalog", "payments"];
    const logs = new Map<string, unknown[]>(services.map((s) => [s, []]));
    const spans = new Map<string, unknown[]>(services.map((s) => [s, []]));
    const hours = Array.from({ length: Math.floor(WINDOW_MS / HOUR_MS) }, () => ({ ok: 0, failed: 0 }));

    const log = (service: string, at: number, level: Level, body: string, values: Record<string, AttrValue>, traceId: string, spanId: string) =>
      logs.get(service)!.push({
        timeUnixNano: nanos(at), observedTimeUnixNano: nanos(at), severityNumber: SEVERITY[level], severityText: level,
        body: { stringValue: body }, attributes: attrs(values), traceId, spanId, flags: 1,
      });

    for (const user of ctx.users) {
      for (let i = 0; i < Number(ctx.options.requests); i++) {
        const usual = pickWeighted([[randInt(20, 180), 8], [randInt(300, 900), 2], [randInt(1500, 4000), 0.4]] as const);
        const start = ctx.timingMode === "burst"
          ? ctx.now - randInt(usual, 60_000)
          : busyMoment(ctx.now - WINDOW_MS + HOUR_MS, ctx.now - usual, timeZoneFor(user.distinctId));
        const age = ctx.now - start;
        const target = pick(ROUTES);
        const during = incident && start >= incident.from && start + SLOWEST_MS < incident.to ? incident.kind : null;
        const hit = during === "database" || (during === "payments" && target.next === "payments");
        const duration = hit ? Math.min(SLOWEST_MS, usual * 6 + 1000) : usual;
        const failed = chance(hit ? 60 : Number(ctx.options.errorPct));
        const traceId = randomHex(16);
        const [root, child, query] = [randomHex(8), randomHex(8), randomHex(8)];
        const status = failed ? { code: 2, message: "upstream failed" } : { code: 1 };
        const who = { posthogDistinctId: user.distinctId, "http.route": target.route, "http.request.method": target.method };

        spans.get("storefront-api")!.push({
          traceId, spanId: root, name: `${target.method} ${target.route}`, kind: 2, startTimeUnixNano: nanos(start), endTimeUnixNano: nanos(start + duration),
          attributes: attrs({ ...who, "http.response.status_code": failed ? 500 : 200 }), status,
        });
        spans.get(target.next)!.push({
          traceId, spanId: child, parentSpanId: root, name: `${target.next}.handle`, kind: 2, startTimeUnixNano: nanos(start + duration * 0.1), endTimeUnixNano: nanos(start + duration * 0.9),
          attributes: attrs({ "rpc.service": target.next }), status,
        }, {
          traceId, spanId: query, parentSpanId: child, name: `SELECT ${target.table}`, kind: 3, startTimeUnixNano: nanos(start + duration * 0.2), endTimeUnixNano: nanos(start + duration * 0.7),
          attributes: attrs({ "db.system.name": "postgresql", "db.collection.name": target.table, "db.query.text": `SELECT * FROM ${target.table} WHERE id = $1` }), status: { code: 1 },
        });

        log("storefront-api", start, "INFO", `${target.method} ${target.route} started`, who, traceId, root);
        log(target.next, start + duration * 0.2, "DEBUG", `Reading ${target.table}`, { table: target.table }, traceId, query);
        if (duration > 1000) log(target.next, start + duration * 0.8, "WARN", `Slow query on ${target.table}: ${duration} ms`, { duration_ms: duration }, traceId, query);
        if (failed) log(target.next, start + duration * 0.9, "ERROR", `${target.next} could not finish the request`, { "error.type": "UpstreamError" }, traceId, child);
        log("storefront-api", start + duration, failed ? "ERROR" : "INFO", `${target.method} ${target.route} ${failed ? 500 : 200} in ${duration} ms`, { ...who, duration_ms: duration }, traceId, root);

        const bucket = hours[Math.min(hours.length - 1, Math.floor(age / HOUR_MS))];
        if (failed) bucket.failed++;
        else bucket.ok++;
      }
    }

    const point = (hoursAgo: number) => {
      const end = ctx.now - hoursAgo * HOUR_MS;
      return { startTimeUnixNano: nanos(end - HOUR_MS), timeUnixNano: nanos(end) };
    };
    const metrics = [
      {
        name: "http.server.request.count", unit: "{request}", description: "Requests handled",
        // 1 is delta, so each hour's point stands alone and sums stay correct.
        sum: {
          aggregationTemporality: 1, isMonotonic: true,
          dataPoints: hours.flatMap((h, i) => [
            { ...point(i), asDouble: h.ok, attributes: attrs({ status: "200" }) },
            { ...point(i), asDouble: h.failed, attributes: attrs({ status: "500" }) },
          ]),
        },
      },
      {
        name: "queue.depth", unit: "{job}", description: "Orders waiting to ship",
        gauge: { dataPoints: hours.map((_, i) => ({ ...point(i), asDouble: Math.round(40 + 25 * Math.sin(i / 3) + randInt(0, 10)), attributes: attrs({ queue: "shipping" }) })) },
      },
      {
        name: "http.server.request.duration", unit: "ms", description: "Request latency",
        histogram: {
          aggregationTemporality: 1,
          dataPoints: hours.map((_, i) => {
            const counts = [randInt(20, 60), randInt(30, 80), randInt(5, 20), randInt(0, 6), randInt(0, 2)];
            const count = counts.reduce((a, b) => a + b, 0);
            return { ...point(i), count: String(count), sum: count * 140, bucketCounts: counts.map(String), explicitBounds: [50, 200, 500, 1500], attributes: attrs({ route: "/api/checkout" }) };
          }),
        },
      },
    ];

    const wrap = (byService: Map<string, unknown[]>, outer: string, inner: string) =>
      [...byService].filter(([, records]) => records.length > 0).map(([service, records]) => ({ resource: resource(service, version), [outer]: [{ scope: { name: "posthog-pasture" }, [inner]: records }] }));
    const size = (m: Map<string, unknown[]>) => [...m.values()].reduce((sum, records) => sum + records.length, 0);

    return {
      events: [],
      otlp: {
        logs: wrap(logs, "scopeLogs", "logRecords"),
        spans: wrap(spans, "scopeSpans", "spans"),
        metrics: [{ resource: resource("storefront-api", version), scopeMetrics: [{ scope: { name: "posthog-pasture" }, metrics }] }],
        counts: { logs: size(logs), spans: size(spans), metrics: hours.length * 4 },
      },
    };
  },
};
