import { describe, expect, it } from "vitest";
import { PRODUCT_COLORS, productForPath } from "./productColors";
import { SCENARIOS } from "./scenarios";
import { TRY_PAGES } from "./tryPages";

/** Oklab, where the distance between two colors matches how different they look. */
function oklab(hex: string): number[] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

describe("product colors", () => {
  it("gives every tour and every page its own entry", () => {
    const paths = [...SCENARIOS.map((s) => `/tours/${s.id}`), "/tours/replays"];
    for (const path of paths) expect(productForPath(path), path).toBe(path.split("/")[2]);
    for (const { href } of TRY_PAGES) expect(productForPath(href), href).toBe(href.slice(1));
  });

  it("keeps every two products easy to tell apart", () => {
    const colors = [...new Set(Object.values(PRODUCT_COLORS))];
    // Only People and identity shares a color under two names.
    expect(colors).toHaveLength(Object.keys(PRODUCT_COLORS).length - 1);
    const tooClose = colors.flatMap((a, i) =>
      colors.slice(i + 1).filter((b) => Math.hypot(...oklab(a).map((v, j) => v - oklab(b)[j])) < 0.1).map((b) => `${a} ${b}`)
    );
    expect(tooClose).toEqual([]);
  });

  it("leaves pages about no product without a color", () => {
    expect(productForPath("/config")).toBeUndefined();
    expect(productForPath("/tours/nope")).toBe("tours");
  });
});
