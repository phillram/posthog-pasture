// Small random helpers shared by the data generators.

export function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Random integer in [min, max]. */
export function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** True `percent` times out of 100. */
export function chance(percent: number): boolean {
  return Math.random() * 100 < percent;
}

/** Pick one item, with each item's odds set by its weight. */
export function pickWeighted<T>(items: readonly (readonly [T, number])[]): T {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [item, weight] of items) {
    roll -= weight;
    if (roll < 0) return item;
  }
  return items[items.length - 1][0];
}

/** Stable number in [0, 1) for a string, so a choice repeats on every run. */
export function hashUnit(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // FNV-1a mixes its high bits poorly on short strings.
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  return (hash >>> 0) / 4294967296;
}

export function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Stable hex for a string, for IDs that must repeat on every run. */
export function hashHex(text: string, bytes: number): string {
  let hex = "";
  for (let i = 0; hex.length < bytes * 2; i++) hex += (hashUnit(`${i}:${text}`) * 4294967296).toString(16).padStart(8, "0");
  return hex.slice(0, bytes * 2);
}

/** A UUIDv7 whose embedded time is `atMs`. `rand` is its other 10 bytes, in hex. */
export function uuidv7(atMs: number, rand = randomHex(10)): string {
  const time = Math.floor(atMs).toString(16).padStart(12, "0");
  const variant = ((parseInt(rand[3], 16) & 0x3) | 0x8).toString(16);
  return `${time.slice(0, 8)}-${time.slice(8)}-7${rand.slice(0, 3)}-${variant}${rand.slice(4, 7)}-${rand.slice(7, 19)}`;
}
