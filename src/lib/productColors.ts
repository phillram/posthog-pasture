import type { CSSProperties } from "react";

const PEOPLE = "#9469f7";

/**
 * One color per PostHog product, keyed by tour id or by page. The menu, cards, pages and event log all read it from here.
 * A page and a tour about the same product share a key, or a constant when their names differ.
 */
export const PRODUCT_COLORS = {
  tours: "#06b6d4",
  events: "#f97316",
  identify: PEOPLE,
  identity: PEOPLE,
  flags: "#22c55e",
  errors: "#ef4444",
  surveys: "#ec4899",
  console: "#9a7b92",
  "web-analytics": "#268bfc",
  journeys: "#a58a07",
  retention: "#219576",
  accounts: "#f0dbb9",
  mobile: "#a2c5ff",
  experiments: "#eab308",
  "early-access": "#a4b999",
  "product-tours": "#03fb48",
  support: "#87e187",
  telemetry: "#2bfdf4",
  ai: "#da2ffc",
  mcp: "#cb89fa",
  csp: "#fa9fb4",
  replays: "#dbec36",
} as const;

export type Product = keyof typeof PRODUCT_COLORS;

function isProduct(key: string): key is Product {
  return Object.hasOwn(PRODUCT_COLORS, key);
}

/** The product a page belongs to, such as "ai" for /tours/ai. Undefined for pages about no product, such as Config. */
export function productForPath(path: string): Product | undefined {
  const [section = "", tour = ""] = path.split("/").filter(Boolean);
  if (section === "tours" && isProduct(tour)) return tour;
  return isProduct(section) ? section : undefined;
}

/** Sets the color behind every `product` class, such as `text-product`, on an element and all it contains. */
export function productStyle(product: Product | undefined): CSSProperties | undefined {
  return product && ({ "--product": PRODUCT_COLORS[product] } as CSSProperties);
}
