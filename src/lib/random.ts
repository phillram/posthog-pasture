// Small random helpers shared by the data generators.

export function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A UUIDv7 whose embedded time is `atMs`. */
export function uuidv7(atMs: number): string {
  const time = Math.floor(atMs).toString(16).padStart(12, "0");
  const rand = randomHex(10);
  const variant = ((parseInt(rand[3], 16) & 0x3) | 0x8).toString(16);
  return `${time.slice(0, 8)}-${time.slice(8)}-7${rand.slice(0, 3)}-${variant}${rand.slice(4, 7)}-${rand.slice(7, 19)}`;
}
