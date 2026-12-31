import { chance, hashHex, hashUnit, pick, pickWeighted, uuidv7 } from "../random";
import { Session, anonymousVisitor, deviceFor, webProps } from "./session";
import { SPREAD } from "../timing";
import { DAY_MS } from "./people";
import { momentIn, recentIncident, releaseAt, releaseNumber, type IncidentKind } from "./story";
import type { CaptureEvent, Scenario } from "./types";

type Frame = { fn: string; file: string; line: number; inApp?: boolean; context?: string };

interface Crash {
  type: string;
  value: () => string;
  platform: "web:javascript" | "node:javascript" | "python";
  handled: boolean;
  level: "error" | "warning" | "fatal";
  frames: Frame[];
  path?: string;
}

// In every list of bugs, frames go from the oldest call to the newest, the
// order PostHog's SDKs send.

/** Bugs that nobody has fixed yet. */
const CRASHES: readonly (readonly [Crash, number])[] = [
  [{
    type: "TypeError", value: () => "Cannot read properties of undefined (reading 'discount')",
    platform: "web:javascript", handled: false, level: "error", path: "/shop/checkout",
    frames: [{ fn: "onClick", file: "shop/checkout.js", line: 88 }, { fn: "applyGiftCard", file: "shop/giftCards.js", line: 31 }],
  }, 30],
  [{
    type: "NetworkError", value: () => `Request to /api/shop/stock failed with status ${pick([500, 502, 503])}`,
    platform: "web:javascript", handled: true, level: "warning", path: "/shop",
    frames: [{ fn: "loadCatalog", file: "shop/catalog.js", line: 12 }, { fn: "fetchStock", file: "shop/api.js", line: 47 }],
  }, 22],
  [{
    type: "ChunkLoadError", value: () => "Loading chunk checkout failed",
    platform: "web:javascript", handled: false, level: "error", path: "/shop/checkout",
    frames: [{ fn: "requireChunk", file: "runtime/loader.js", line: 204, inApp: false }],
  }, 8],
  [{
    type: "PaymentDeclinedError", value: () => `Card declined: ${pick(["insufficient_funds", "expired_card", "do_not_honor"])}`,
    platform: "node:javascript", handled: true, level: "warning",
    frames: [
      { fn: "processCheckout", file: "server/checkout.ts", line: 64, context: "  const charge = await chargeCard(order);" },
      { fn: "chargeCard", file: "server/payments.ts", line: 29, context: "  throw new PaymentDeclinedError(result.code);" },
    ],
  }, 18],
  [{
    type: "OperationalError", value: () => "connection to server timed out",
    platform: "python", handled: false, level: "fatal",
    frames: [
      { fn: "run_nightly_sync", file: "jobs/inventory.py", line: 41, context: "    rows = load_stock(cursor)" },
      { fn: "load_stock", file: "jobs/db.py", line: 17, context: "    cursor.execute(STOCK_QUERY)" },
    ],
  }, 7],
  [{
    type: "KeyError", value: () => "'warehouse_id'",
    platform: "python", handled: true, level: "error",
    frames: [{ fn: "build_shipment", file: "jobs/shipping.py", line: 73, context: "    warehouse = order['warehouse_id']" }],
  }, 10],
];

/** Bugs that arrive with a release and get fixed later. When the list starts over, an old bug comes back. */
const RELEASE_BUGS: readonly Crash[] = [
  {
    type: "RangeError", value: () => "Invalid time value", platform: "web:javascript", handled: false, level: "error", path: "/shop/checkout",
    frames: [{ fn: "render", file: "shop/deliveryDate.js", line: 22 }, { fn: "formatDate", file: "shop/dates.js", line: 9 }],
  },
  {
    type: "ValidationError", value: () => `Unknown currency: ${pick(["AUD", "BRL", "ZAR"])}`, platform: "node:javascript", handled: true, level: "error",
    frames: [{ fn: "createOrder", file: "server/orders.ts", line: 51, context: "  const total = convert(cart.total, currency);" }, { fn: "convert", file: "server/currency.ts", line: 14, context: "  throw new ValidationError(`Unknown currency: ${currency}`);" }],
  },
  {
    type: "ReferenceError", value: () => "wishlist is not defined", platform: "web:javascript", handled: false, level: "error", path: "/shop",
    frames: [{ fn: "onMount", file: "shop/productCard.js", line: 40 }, { fn: "restoreWishlist", file: "shop/wishlist.js", line: 6 }],
  },
  {
    type: "MemoryError", value: () => "could not allocate the export buffer", platform: "python", handled: false, level: "fatal",
    frames: [{ fn: "export_orders", file: "jobs/exports.py", line: 58, context: "    rows = [serialize(o) for o in orders]" }],
  },
  {
    type: "SyntaxError", value: () => "Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON", platform: "web:javascript", handled: true, level: "warning", path: "/shop/help",
    frames: [{ fn: "sendMessage", file: "shop/help.js", line: 33 }, { fn: "parseReply", file: "shop/api.js", line: 71 }],
  },
  {
    type: "TimeoutError", value: () => `Search took longer than ${pick([3000, 5000])} ms`, platform: "node:javascript", handled: true, level: "warning",
    frames: [{ fn: "handleSearch", file: "server/search.ts", line: 27, context: "  const hits = await withTimeout(index.query(text));" }],
  },
  {
    type: "ZeroDivisionError", value: () => "division by zero", platform: "python", handled: false, level: "error",
    frames: [{ fn: "daily_report", file: "jobs/reports.py", line: 88, context: "    rate = refunds / orders" }],
  },
  {
    type: "QuotaExceededError", value: () => "The cart could not be saved in this browser", platform: "web:javascript", handled: true, level: "warning", path: "/shop",
    frames: [{ fn: "addToCart", file: "shop/cart.js", line: 19 }, { fn: "saveCart", file: "shop/cart.js", line: 64 }],
  },
  {
    type: "UnicodeDecodeError", value: () => "'utf-8' codec can't decode byte 0xe9", platform: "python", handled: true, level: "error",
    frames: [{ fn: "import_suppliers", file: "jobs/suppliers.py", line: 30, context: "    text = raw.decode('utf-8')" }],
  },
  {
    type: "DuplicateOrderError", value: () => "This order was already placed", platform: "node:javascript", handled: true, level: "error",
    frames: [{ fn: "createOrder", file: "server/orders.ts", line: 77, context: "  if (await exists(key)) throw new DuplicateOrderError();" }],
  },
];

/** How long after a release its bug is first seen. */
const FIRST_REPORT_MS = 3_600_000;

interface LiveBug {
  crash: Crash;
  weight: number;
  since: number;
}

/** Bugs from recent releases. Each is loudest at first and is fixed within 5 to 20 days. */
export function liveBugs(now: number): LiveBug[] {
  const latest = releaseAt(now).number;
  const bugs: LiveBug[] = [];
  for (let number = Math.max(0, latest - 2); number <= latest; number++) {
    const { at } = releaseNumber(number);
    const life = 5 + hashUnit(`bug:${number}`) * 15;
    const age = (now - at) / DAY_MS;
    if (now - at > FIRST_REPORT_MS && age < life) bugs.push({ crash: RELEASE_BUGS[number % RELEASE_BUGS.length], weight: 8 + 30 * (1 - age / life), since: at });
  }
  return bugs;
}

/** What an incident throws. A model outage only shows in AI observability. */
const INCIDENT_CRASHES: Record<IncidentKind, Crash | null> = {
  payments: {
    type: "PaymentGatewayError", value: () => `Payment provider returned ${pick([502, 503, 504])}`, platform: "node:javascript", handled: false, level: "fatal",
    frames: [{ fn: "processCheckout", file: "server/checkout.ts", line: 64, context: "  const charge = await chargeCard(order);" }, { fn: "chargeCard", file: "server/payments.ts", line: 41, context: "  throw new PaymentGatewayError(response.status);" }],
  },
  database: {
    type: "PoolTimeoutError", value: () => "No database connection became free within 10 seconds", platform: "node:javascript", handled: false, level: "fatal",
    frames: [{ fn: "listProducts", file: "server/products.ts", line: 18, context: "  const db = await pool.acquire();" }, { fn: "acquire", file: "server/pool.ts", line: 36, context: "  throw new PoolTimeoutError(limit);" }],
  },
  ai_provider: null,
};

const LIBS = { "web:javascript": "web", "node:javascript": "posthog-node", python: "posthog-python" } as const;

export const errors: Scenario = {
  id: "errors",
  label: "Error tracking",
  emoji: "🐞",
  description: "Browser, Node and Python code throws recurring errors, new bugs after each release, and a burst during an incident.",
  sends: [
    "About six lasting issues, and new ones that arrive with a release and get fixed later",
    "On some days, an incident with one loud issue",
    "Handled and unhandled errors at three severity levels",
    "Stack traces, and the page the user was on",
  ],
  destinations: [{ label: "Error tracking", path: "/error_tracking" }],
  options: [
    { id: "repeatPct", type: "number", label: "Users who hit it again", help: "Repeats raise an issue's count without raising its users.", min: 0, max: 100, unit: "%", presets: [0, 30, 80], default: 30 },
    { id: "spike", type: "toggle", label: "Simulate a spike", help: "Send every user into the same checkout error.", default: false },
  ],
  defaultUsers: 40,
  maxUsers: 300,
  daily: { users: 40 },
  returning: { from: "regulars", pct: 80 },
  build(ctx) {
    const bugs = liveBugs(ctx.now);
    const incident = recentIncident(ctx.now, ctx.timingMode);
    const incidentCrash = incident && INCIDENT_CRASHES[incident.kind];
    const ordinary = [...CRASHES, ...bugs.map((bug) => [bug.crash, bug.weight] as const)];
    const events: CaptureEvent[] = ctx.users.flatMap((user, index) => {
      const inIncident = !ctx.options.spike && incidentCrash !== null && chance(50);
      const crash = ctx.options.spike ? CRASHES[0][0] : inIncident ? incidentCrash : pickWeighted(ordinary);
      const isWeb = crash.platform === "web:javascript";
      // Errors hit people who aren't logged in too, but only in a browser.
      const visitor = isWeb && chance(50) ? anonymousVisitor() : undefined;
      const common = {
        ...(isWeb ? { ...deviceFor(user), ...webProps(ctx.siteUrl, crash.path ?? "/shop", "Hedgehog shop") } : {}),
        $lib: LIBS[crash.platform],
        ...visitor?.common,
      };
      const releasedAt = bugs.find((bug) => bug.crash === crash)?.since ?? 0;
      const isNew = ctx.now - releasedAt < SPREAD[ctx.timingMode];
      const endAt = inIncident ? momentIn(incident!) : isNew ? momentIn({ from: releasedAt + FIRST_REPORT_MS, to: ctx.now }) : undefined;
      const session = new Session(ctx, user, { index, ...visitor, common, endAt });
      if (isWeb) session.add("$pageview");

      const times = chance(Number(ctx.options.repeatPct)) ? 3 : 1;
      for (let i = 0; i < times; i++) {
        session.add("$exception", {
          $exception_level: crash.level,
          $exception_list: [{
            type: crash.type,
            value: crash.value(),
            mechanism: { type: "generic", handled: crash.handled, synthetic: false },
            stacktrace: {
              type: "raw",
              frames: crash.frames.map((f) => ({
                platform: crash.platform,
                // Web frames carry no URL, or PostHog would try to download
                // source maps for files that don't exist.
                filename: f.file,
                ...(crash.platform === "python" ? { abs_path: `/app/${f.file}`, module: f.file.replace(/\//g, ".").replace(/\.py$/, "") } : {}),
                function: f.fn,
                lineno: f.line,
                colno: 11,
                in_app: f.inApp ?? true,
                ...(f.context ? { context_line: f.context, pre_context: [], post_context: [] } : {}),
              })),
            },
          }],
        });
      }
      return session.build().map((event) => ({
        ...event,
        properties: { ...event.properties, release: releaseAt(Date.parse(event.timestamp)).version },
      }));
    });

    const { version, at } = releaseAt(ctx.now);
    if (ctx.timingMode === "1d" && at <= ctx.now && ctx.now - at < DAY_MS) {
      events.push({
        // The same ID on every run, so a release is counted once.
        uuid: uuidv7(at, hashHex(`release:${version}`, 10)),
        event: "pasture_release_deployed",
        distinct_id: "pasture_deploy_bot",
        timestamp: new Date(at).toISOString(),
        properties: { ...ctx.tags, $lib: "posthog-node", $process_person_profile: false, version },
      });
    }
    return { events };
  },
};
