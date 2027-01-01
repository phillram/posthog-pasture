import { productProps, purchaseProps } from "./purchase";
import { pick } from "./random";
import { SHOP_PRODUCTS, type ShopProduct } from "./shopCatalog";

// ── Step + Flow types ────────────────────────────────────────────────────────

export interface JourneyStep {
  /** PostHog event name. Custom events are prefixed `pasture_`. */
  event: string;
  props?: Record<string, unknown>;
  /** Properties that differ per person, merged over `props`. `product` is the one this person came for. */
  dynamicProps?: (product: ShopProduct) => Record<string, unknown>;
}

export interface Flow {
  id: string;
  label: string;
  emoji: string;
  description: string;
  /** Ordered events fired for each user that runs this flow. */
  steps: JourneyStep[];
}

// ── Catalog helpers ──────────────────────────────────────────────────────────

const SEARCH_QUERIES = [
  "hedgehog plushie",
  "limited edition mug",
  "sticker pack",
  "hoodie size large",
  "gift ideas",
  "new arrivals",
  "discount codes",
  "shipping policy",
];
const SUPPORT_SUBJECTS = ["Order not received", "Refund request", "Account access", "Bug report"];

const BROWSED: JourneyStep = { event: "pasture_product_viewed", dynamicProps: () => productProps(pick(SHOP_PRODUCTS)) };
const VIEWED: JourneyStep = { event: "pasture_product_viewed", dynamicProps: productProps };
const ADDED_TO_CART: JourneyStep = { event: "pasture_add_to_cart", dynamicProps: (product) => ({ ...productProps(product), qty: 1 }) };
const CHECKOUT_STARTED: JourneyStep = { event: "pasture_checkout_started", dynamicProps: ({ price }) => ({ cart_value: price }) };
const PURCHASED: JourneyStep = { event: "pasture_purchase", dynamicProps: (product) => purchaseProps(product) };

function pageview(path: string): JourneyStep {
  return {
    event: "$pageview",
    props: {
      $current_url: `https://pasture.test${path}`,
      $pathname: path,
      pasture_route: path,
    },
  };
}

// ── Flow catalog ─────────────────────────────────────────────────────────────

export const FLOWS: Flow[] = [
  {
    id: "shopper",
    label: "Shopper",
    emoji: "🛒",
    description: "Browses products and completes a purchase.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/"),
      pageview("/products"),
      VIEWED,
      ADDED_TO_CART,
      pageview("/checkout"),
      CHECKOUT_STARTED,
      PURCHASED,
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "window_shopper",
    label: "Window Shopper",
    emoji: "🪟",
    description: "Looks around but never buys.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/"),
      pageview("/products"),
      BROWSED,
      BROWSED,
      BROWSED,
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "new_signup",
    label: "New Signup",
    emoji: "✨",
    description: "First-time visitor registers and lands on the dashboard.",
    steps: [
      pageview("/"),
      pageview("/register"),
      { event: "pasture_form_submitted", props: { form_name: "register" } },
      { event: "pasture_signup", props: { source: "organic" } },
      { event: "pasture_user_logged_in", props: { method: "registration" } },
      pageview("/dashboard"),
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "search_and_browse",
    label: "Search & Browse",
    emoji: "🔍",
    description: "Searches the catalogue and clicks results.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/"),
      { event: "pasture_search_performed", dynamicProps: () => ({ query: pick(SEARCH_QUERIES) }) },
      pageview("/search"),
      BROWSED,
      BROWSED,
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "checkout_abandon",
    label: "Checkout Abandon",
    emoji: "🛑",
    description: "Adds to cart, starts checkout, then leaves.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/products"),
      VIEWED,
      ADDED_TO_CART,
      pageview("/cart"),
      CHECKOUT_STARTED,
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "feature_explorer",
    label: "Feature Explorer",
    emoji: "🧭",
    description: "Pokes around the dashboard's features.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/dashboard"),
      { event: "pasture_feature_used", props: { feature: "charts" } },
      { event: "pasture_feature_used", props: { feature: "reports" } },
      { event: "pasture_feature_used", props: { feature: "exports" } },
      pageview("/settings"),
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "support_ticket",
    label: "Support Ticket",
    emoji: "🎟️",
    description: "Visits help, searches, files a ticket.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/help"),
      { event: "pasture_search_performed", dynamicProps: () => ({ query: pick(SEARCH_QUERIES) }) },
      {
        event: "pasture_form_submitted",
        dynamicProps: () => ({ form_name: "support", subject: pick(SUPPORT_SUBJECTS) }),
      },
      { event: "pasture_user_logged_out" },
    ],
  },
  {
    id: "power_user",
    label: "Power User",
    emoji: "⚡",
    description: "Heavy session: explores features and makes a purchase.",
    steps: [
      { event: "pasture_user_logged_in", props: { method: "email" } },
      pageview("/dashboard"),
      { event: "pasture_feature_used", props: { feature: "charts" } },
      { event: "pasture_feature_used", props: { feature: "dashboards" } },
      pageview("/products"),
      VIEWED,
      ADDED_TO_CART,
      pageview("/checkout"),
      PURCHASED,
      { event: "pasture_feature_used", props: { feature: "reports" } },
      { event: "pasture_user_logged_out" },
    ],
  },
];

export function findFlow(id: string): Flow | undefined {
  return FLOWS.find((f) => f.id === id);
}
