import { describe, expect, it } from "vitest";
import { REPLAY_SCRIPTS, newReplayVisitor, type ReplayStep } from "./replayScripts";
import { SHOP_PRODUCTS } from "./shopCatalog";

/** Walks the steps through the shop's pages, and returns the first one that has nothing to act on. */
function firstImpossibleStep(steps: ReplayStep[]): string | undefined {
  let page = "home";
  let search = "";
  let cart = 0;
  for (const step of steps) {
    if (step.do === "pause" || step.do === "scroll") continue;
    const on = step.on.replace("shop-", "");
    const product = SHOP_PRODUCTS.find((p) => on === `product-${p.id}`);
    const possible =
      on.startsWith("nav-") ||
      (page === "home" && (on === "search" || product?.name.toLowerCase().includes(search))) ||
      (page === "product" && ["add-to-cart", "size-guide"].includes(on)) ||
      (page === "checkout" && (["name", "email", "gift-card", "apply-gift-card"].includes(on) || (on === "place-order" && cart > 0))) ||
      (page === "help" && (["feedback", "feedback-email", "send-feedback"].includes(on) || /^faq-[0-2]$/.test(on)));
    if (!possible) return `${step.on} on the ${page} page`;
    if (on === "search" && step.do === "type") search = step.text;
    if (on === "add-to-cart") cart++;
    if (product) page = "product";
    if (on.startsWith("nav-")) page = on.slice(4);
  }
}

describe.each(REPLAY_SCRIPTS.map((s) => [s.id, s] as const))("%s", (_, script) => {
  const visits = Array.from({ length: 300 }, () => script.steps(newReplayVisitor()));

  it("only ever uses things that are on the page at the time", () => {
    expect(visits.map(firstImpossibleStep).filter(Boolean)).toEqual([]);
  });

  it("differs from visit to visit", () => {
    expect(new Set(visits.map((steps) => JSON.stringify(steps))).size).toBeGreaterThan(200);
  });
});

it("brings some visitors back, always under the same name", () => {
  const names = new Map<string, Set<string>>();
  for (let i = 0; i < 500; i++) {
    const { name, email } = newReplayVisitor();
    names.set(email, (names.get(email) ?? new Set()).add(name));
  }
  expect(names.size).toBeLessThan(400);
  expect([...names.values()].every((used) => used.size === 1)).toBe(true);
});
