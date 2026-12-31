import { chance, pick, pickWeighted } from "../random";
import { Session, anonymousVisitor, deviceFor, webProps } from "./session";
import type { Scenario } from "./types";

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

// Frames are listed oldest call first, the order PostHog's SDKs send.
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

const LIBS = { "web:javascript": "web", "node:javascript": "posthog-node", python: "posthog-python" } as const;

export const errors: Scenario = {
  id: "errors",
  label: "Error tracking",
  emoji: "🐞",
  description: "Browser, Node and Python code throws a handful of recurring errors, with stack traces.",
  sends: [
    "Exceptions that group into about six issues",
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
    const release = `pasture-${new Date(ctx.now).toISOString().slice(0, 7)}`;
    const events = ctx.users.flatMap((user, index) => {
      const crash = ctx.options.spike ? CRASHES[0][0] : pickWeighted(CRASHES);
      const isWeb = crash.platform === "web:javascript";
      // Errors hit people who aren't logged in too, but only in a browser.
      const visitor = isWeb && chance(50) ? anonymousVisitor() : undefined;
      const common = {
        ...(isWeb ? { ...deviceFor(user), ...webProps(ctx.siteUrl, crash.path ?? "/shop", "Hedgehog shop") } : {}),
        $lib: LIBS[crash.platform],
        release,
        ...visitor?.common,
      };
      const session = new Session(ctx, user, { index, ...visitor, common });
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
      return session.build();
    });
    return { events };
  },
};
