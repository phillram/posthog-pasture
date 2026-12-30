// What each kind of shop visitor does. Every visit builds its own steps, so no
// two recordings are the same. The shop page plays them in your own browser, and
// scripts/record-replays.ts plays them in headless Chrome every day. Node loads
// this file directly, so its imports need their .ts endings.

import { chance, pick, randInt } from "./random.ts";
import { SHOP_PRODUCTS, type ShopProduct } from "./shopCatalog.ts";

export type ReplayStep =
  | { do: "click"; on: string }
  | { do: "rage"; on: string }
  | { do: "type"; on: string; text: string }
  | { do: "scroll"; to: number }
  | { do: "pause"; ms: number };

export interface ReplayVisitor {
  name: string;
  email: string;
}

export interface ReplayScript {
  id: string;
  label: string;
  emoji: string;
  description: string;
  /** A new, random visit each time. It always starts on the shop's front page. */
  steps: (visitor: ReplayVisitor) => ReplayStep[];
}

// ── Pieces of a visit ────────────────────────────────────────────────────────

const click = (on: string): ReplayStep => ({ do: "click", on });
const type = (on: string, text: string): ReplayStep => ({ do: "type", on, text });
const pause = (min: number, max: number): ReplayStep => ({ do: "pause", ms: randInt(min, max) });

function someProducts(min: number, max: number): ShopProduct[] {
  const shuffled = SHOP_PRODUCTS.map((product) => ({ product, order: Math.random() })).sort((a, b) => a.order - b.order);
  return shuffled.slice(0, randInt(min, max)).map(({ product }) => product);
}

/** Look down the page and come back up, or just wait. */
function read(): ReplayStep[] {
  if (chance(30)) return [pause(800, 3000)];
  return [{ do: "scroll", to: randInt(250, 700) }, pause(900, 5000), { do: "scroll", to: 0 }];
}

/** Search for a product. Only for a visitor's first one, because the shop keeps the search. */
function search(product: ShopProduct): ReplayStep[] {
  return [type("shop-search", product.name.split(" ").at(-1)!.toLowerCase()), pause(500, 1500), click(`shop-product-${product.id}`)];
}

/** Open products one by one from the front page, doing something on each. */
function browse(products: ShopProduct[], onEach: (product: ShopProduct) => ReplayStep[]): ReplayStep[] {
  return products.flatMap((product, i) => [
    ...(i > 0 ? [click("shop-nav-home"), pause(300, 1200)] : []),
    click(`shop-product-${product.id}`),
    ...onEach(product),
  ]);
}

function checkOut(visitor: ReplayVisitor): ReplayStep[] {
  return [
    click("shop-nav-checkout"),
    type("shop-name", visitor.name),
    type("shop-email", visitor.email),
    click("shop-place-order"),
    pause(1500, 3000),
  ];
}

function askForHelp(visitor: ReplayVisitor, message: string): ReplayStep[] {
  return [type("shop-feedback", message), type("shop-feedback-email", visitor.email), click("shop-send-feedback")];
}

const GIFT_CARDS = ["HEDGEHOG10", "QUILLS20", "WINTER-BURROW", "FREESHIP", "0000 1111 2222"];

const MESSAGES = [
  "My tote arrived in the wrong color.",
  "The gift card box does nothing when I press Apply.",
  "Do you have the hoodie in a larger size?",
  "Can I change the address on my order?",
  "Lovely mug, but the handle is a bit prickly.",
  "I was charged twice for one sticker pack.",
];

// ── Visitors ─────────────────────────────────────────────────────────────────

export const REPLAY_SCRIPTS: ReplayScript[] = [
  {
    id: "buyer",
    label: "Happy buyer",
    emoji: "🛒",
    description: "Compares a few products, reads about them, and checks out.",
    steps: (visitor) => {
      const add = [click("shop-add-to-cart"), pause(300, 1200)];
      const products = someProducts(1, 3);
      const shopping =
        products.length === 1
          ? [...search(products[0]), ...read(), ...add]
          : browse(products, (product) => [...read(), ...(product === products[0] || chance(50) ? add : [])]);
      return [pause(600, 2500), ...shopping, ...checkOut(visitor)];
    },
  },
  {
    id: "abandoner",
    label: "Leaves at checkout",
    emoji: "🛑",
    description: "Fills a cart, starts to check out, and gives up before paying.",
    steps: (visitor) => [
      ...browse(someProducts(1, 2), () => [...read(), click("shop-add-to-cart")]),
      click("shop-nav-checkout"),
      type("shop-name", visitor.name),
      pause(2000, 7000),
      click(pick(["shop-nav-home", "shop-nav-help"])),
      pause(800, 2500),
    ],
  },
  {
    id: "frustrated",
    label: "Frustrated by a bug",
    emoji: "😤",
    description: "Hits a broken gift card button, clicks it again and again, and causes real errors.",
    steps: (visitor) => [
      ...browse(someProducts(1, 1), () => [click("shop-add-to-cart")]),
      click("shop-nav-checkout"),
      type("shop-gift-card", pick(GIFT_CARDS)),
      click("shop-apply-gift-card"),
      ...Array.from({ length: randInt(1, 3) }, (): ReplayStep[] => [pause(1000, 2500), { do: "rage", on: "shop-apply-gift-card" }]).flat(),
      pause(1000, 2000),
      click("shop-nav-help"),
      ...(chance(50) ? askForHelp(visitor, MESSAGES[1]) : []),
      pause(1000, 2500),
    ],
  },
  {
    id: "browser",
    label: "Just looking",
    emoji: "🪟",
    description: "Opens several products, may tap a size guide that does nothing, and buys nothing.",
    steps: () => [
      ...read(),
      ...browse(someProducts(2, 5), () => [...read(), ...(chance(40) ? [click("shop-size-guide"), pause(3000, 4000)] : [])]),
    ],
  },
  {
    id: "help-seeker",
    label: "Looking for help",
    emoji: "🛟",
    description: "Reads the help page and sends a message.",
    steps: (visitor) => [
      ...(chance(40) ? browse(someProducts(1, 1), read) : []),
      click("shop-nav-help"),
      ...[0, 1, 2].filter(() => chance(65)).flatMap((i) => [click(`shop-faq-${i}`), pause(900, 3000)]),
      ...askForHelp(visitor, pick(MESSAGES)),
      pause(1000, 2500),
    ],
  },
  {
    id: "quick-buyer",
    label: "Quick repeat order",
    emoji: "⚡",
    description: "Knows what they want, buys it, and is gone in seconds.",
    steps: (visitor) => [
      ...search(pick(SHOP_PRODUCTS)),
      ...Array.from({ length: randInt(1, 3) }, () => click("shop-add-to-cart")),
      ...checkOut(visitor),
    ],
  },
];

export function findReplayScript(id: string | null): ReplayScript | undefined {
  return REPLAY_SCRIPTS.find((s) => s.id === id);
}

const FIRST_NAMES = ["Bramble", "Quillan", "Hazel", "Fern", "Moss", "Juniper", "Acorn", "Clover", "Rowan", "Thistle"];
const LAST_NAMES = ["Burrow", "Thicket", "Hedgerow", "Nettle", "Underleaf", "Pricklewood"];
const REGULARS = 20;

/** Half the visitors are regulars, who come back on later days as the same person. */
export function newReplayVisitor(): ReplayVisitor {
  const regular = chance(50) ? randInt(0, REGULARS - 1) : null;
  const id = regular === null ? Math.random().toString(36).slice(2, 8) : `regular_${String(regular + 1).padStart(2, "0")}`;
  const first = regular === null ? pick(FIRST_NAMES) : FIRST_NAMES[regular % FIRST_NAMES.length];
  const last = regular === null ? pick(LAST_NAMES) : LAST_NAMES[regular % LAST_NAMES.length];
  return { name: `${first} ${last}`, email: `pasture_replay_${id}@pasture.test` };
}
