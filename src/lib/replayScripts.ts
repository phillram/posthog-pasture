// What each shop visitor does, step by step. The shop page plays these back in
// your own browser, and scripts/record-replays.ts plays the same ones in
// headless Chrome every day. Node loads this file directly, so keep it free of
// imports.

export type ReplayStep =
  | { do: "click"; on: string }
  | { do: "rage"; on: string }
  | { do: "type"; on: string; text: string }
  | { do: "scroll"; to: number }
  | { do: "pause"; ms: number };

export interface ReplayScript {
  id: string;
  label: string;
  emoji: string;
  description: string;
  /** Window size for the daily run. Your own browser keeps its size. */
  viewport: { width: number; height: number; mobile: boolean };
  steps: ReplayStep[];
}

const DESKTOP = { width: 1440, height: 900, mobile: false };
const TABLET = { width: 820, height: 1180, mobile: true };
const PHONE = { width: 393, height: 852, mobile: true };

/** `{name}` and `{email}` in typed text become this visitor's own. */
export const REPLAY_SCRIPTS: ReplayScript[] = [
  {
    id: "buyer",
    label: "Happy buyer",
    emoji: "🛒",
    description: "Searches for a mug, reads about it, and checks out.",
    viewport: DESKTOP,
    steps: [
      { do: "pause", ms: 1200 },
      { do: "type", on: "shop-search", text: "mug" },
      { do: "pause", ms: 900 },
      { do: "click", on: "shop-product-mug" },
      { do: "scroll", to: 500 },
      { do: "pause", ms: 1500 },
      { do: "scroll", to: 0 },
      { do: "click", on: "shop-add-to-cart" },
      { do: "click", on: "shop-nav-checkout" },
      { do: "type", on: "shop-name", text: "{name}" },
      { do: "type", on: "shop-email", text: "{email}" },
      { do: "click", on: "shop-place-order" },
      { do: "pause", ms: 2000 },
    ],
  },
  {
    id: "abandoner",
    label: "Leaves at checkout",
    emoji: "🛑",
    description: "On a phone, starts to check out and gives up before paying.",
    viewport: PHONE,
    steps: [
      { do: "scroll", to: 400 },
      { do: "pause", ms: 900 },
      { do: "click", on: "shop-product-hoodie" },
      { do: "pause", ms: 1200 },
      { do: "click", on: "shop-add-to-cart" },
      { do: "click", on: "shop-nav-checkout" },
      { do: "type", on: "shop-name", text: "{name}" },
      { do: "pause", ms: 3000 },
      { do: "scroll", to: 0 },
      { do: "click", on: "shop-nav-home" },
      { do: "pause", ms: 1500 },
    ],
  },
  {
    id: "frustrated",
    label: "Frustrated by a bug",
    emoji: "😤",
    description: "Hits a broken gift card button, clicks it again and again, and causes real errors.",
    viewport: DESKTOP,
    steps: [
      { do: "click", on: "shop-product-plushie" },
      { do: "click", on: "shop-add-to-cart" },
      { do: "click", on: "shop-nav-checkout" },
      { do: "type", on: "shop-gift-card", text: "HEDGEHOG10" },
      { do: "click", on: "shop-apply-gift-card" },
      { do: "pause", ms: 1500 },
      { do: "rage", on: "shop-apply-gift-card" },
      { do: "pause", ms: 1800 },
      { do: "rage", on: "shop-apply-gift-card" },
      { do: "pause", ms: 1500 },
      { do: "click", on: "shop-nav-help" },
      { do: "pause", ms: 2000 },
    ],
  },
  {
    id: "browser",
    label: "Just looking",
    emoji: "🪟",
    description: "On a tablet, opens a few products and taps a size guide that does nothing.",
    viewport: TABLET,
    steps: [
      { do: "scroll", to: 300 },
      { do: "scroll", to: 0 },
      { do: "click", on: "shop-product-beanie" },
      { do: "click", on: "shop-size-guide" },
      { do: "pause", ms: 3500 },
      { do: "click", on: "shop-nav-home" },
      { do: "click", on: "shop-product-tote" },
      { do: "pause", ms: 1500 },
      { do: "click", on: "shop-nav-home" },
      { do: "click", on: "shop-product-stickers" },
      { do: "pause", ms: 1500 },
    ],
  },
  {
    id: "help-seeker",
    label: "Looking for help",
    emoji: "🛟",
    description: "Reads the help page and sends a message.",
    viewport: DESKTOP,
    steps: [
      { do: "click", on: "shop-nav-help" },
      { do: "pause", ms: 900 },
      { do: "click", on: "shop-faq-0" },
      { do: "pause", ms: 1500 },
      { do: "click", on: "shop-faq-1" },
      { do: "pause", ms: 1500 },
      { do: "type", on: "shop-feedback", text: "My tote arrived in the wrong color." },
      { do: "click", on: "shop-send-feedback" },
      { do: "pause", ms: 1500 },
    ],
  },
  {
    id: "quick-buyer",
    label: "Quick repeat order",
    emoji: "⚡",
    description: "On a phone, knows what they want and is gone in seconds.",
    viewport: PHONE,
    steps: [
      { do: "type", on: "shop-search", text: "sticker" },
      { do: "click", on: "shop-product-stickers" },
      { do: "click", on: "shop-add-to-cart" },
      { do: "click", on: "shop-add-to-cart" },
      { do: "click", on: "shop-nav-checkout" },
      { do: "type", on: "shop-name", text: "{name}" },
      { do: "type", on: "shop-email", text: "{email}" },
      { do: "click", on: "shop-place-order" },
      { do: "pause", ms: 1800 },
    ],
  },
];

export function findReplayScript(id: string | null): ReplayScript | undefined {
  return REPLAY_SCRIPTS.find((s) => s.id === id);
}

export function newReplayVisitor(): { name: string; email: string } {
  const id = Math.random().toString(36).slice(2, 8);
  return { name: `Replay visitor ${id}`, email: `pasture_replay_${id}@pasture.test` };
}

export function fillText(text: string, visitor: { name: string; email: string }): string {
  return text.replace("{name}", visitor.name).replace("{email}", visitor.email);
}
