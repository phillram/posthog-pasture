import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/api/warehouse/[table]/route";
import { warehouseRows, type WarehouseRow } from "./warehouse";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const HOUR_MS = 3_600_000;

const get = (table: string, query = "") =>
  GET(new Request(`https://pasture.test/api/warehouse/${table}${query}`), { params: Promise.resolve({ table }) });

describe("warehouse feed", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => void vi.useRealTimers());

  it("pages through every order once, even when orders change between pages", async () => {
    const seen: WarehouseRow[] = [];
    let next: string | null = "https://pasture.test/api/warehouse/orders";
    let pages = 0;
    while (next) {
      const body: { data: WarehouseRow[]; next: string | null } = await (
        await GET(new Request(next), { params: Promise.resolve({ table: "orders" }) })
      ).json();
      seen.push(...body.data);
      next = body.next;
      pages++;
      vi.advanceTimersByTime(6 * HOUR_MS);
    }
    expect(pages).toBeGreaterThan(1);
    expect(seen).toEqual(warehouseRows("orders", NOW));
    expect(new Set(seen.map((r) => r.id)).size).toBe(seen.length);
  });

  it("gets a later sync up to date from only the changed rows", () => {
    const later = NOW + 30 * HOUR_MS;
    for (const table of ["orders", "refunds", "invoices", "products", "customers"] as const) {
      const synced = new Map(warehouseRows(table, NOW).map((r) => [r.id, r]));
      const lastSeen = Math.max(...[...synced.values()].map((r) => Date.parse(r.updated_at)));
      for (const row of warehouseRows(table, later, lastSeen)) synced.set(row.id, row);
      for (const row of warehouseRows(table, later)) expect(synced.get(row.id)).toEqual(row);
    }
  });

  it("sends the new email of customers PostHog imported under their old one", () => {
    const later = Date.parse("2027-01-02T00:00:00Z");
    const lastSeen = Date.parse("2026-12-31T00:00:00Z");
    expect(warehouseRows("customers", later, lastSeen)).toEqual(warehouseRows("customers", later));
  });

  it("only refers to rows that exist, and never dates one in the future", () => {
    const ids = (table: "customers" | "products" | "orders") => new Set(warehouseRows(table, NOW).map((r) => r.id));
    const [customers, products, orders] = [ids("customers"), ids("products"), ids("orders")];
    for (const order of warehouseRows("orders", NOW)) {
      expect(customers.has(String(order.customer_id))).toBe(true);
      expect(products.has(String(order.product_id))).toBe(true);
      expect(Date.parse(order.updated_at)).toBeLessThanOrEqual(NOW);
    }
    const refunds = warehouseRows("refunds", NOW);
    expect(refunds.length).toBeGreaterThan(0);
    for (const refund of refunds) expect(orders.has(String(refund.order_id))).toBe(true);
  });

  it("rejects unknown tables and bad queries", async () => {
    expect((await get("toString")).status).toBe(404);
    expect((await get("orders", "?updated_since=soon")).status).toBe(400);
    expect((await get("orders", "?offset=-1")).status).toBe(400);
    expect((await get("orders", `?as_of=${NOW + 1}`)).status).toBe(400);
  });
});
