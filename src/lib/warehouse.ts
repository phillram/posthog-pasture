import { hashUnit } from "./random";
import { COHORT_WEEKS, COMPANIES, DAY_MS, PLAN_PRICE, WEEK_MS, companyOf, regularUser, regularsIn } from "./scenarios/people";
import type { SimUser } from "./scenarios/types";
import { busyMoment, dayVolume } from "./traffic";
import { SHOP_PRODUCTS, type ShopProduct } from "./shopCatalog";

// Made-up business data for PostHog's data warehouse to import. Every value
// comes from a hash of the row's ID, so a row reads the same on every sync.

const ORDER_DAYS = 90;
const INVOICE_MONTHS = 12;

export interface WarehouseRow {
  id: string;
  created_at: string;
  updated_at: string;
  [column: string]: string | number | null;
}

const iso = (ms: number) => new Date(ms).toISOString();
const cents = (amount: number) => Math.round(amount * 100) / 100;
/** Stable whole number in [min, max] for a string. */
const between = (seed: string, min: number, max: number) => min + Math.floor(hashUnit(seed) * (max - min + 1));

/**
 * From this day, orders follow the shop's busy days and hours. Earlier days
 * keep the orders PostHog already imported.
 */
const VOLUME_FROM_DAY = Date.UTC(2027, 0, 8) / DAY_MS;

function orderCount(day: number): number {
  const count = between(`orders:${day}`, 15, 35);
  return day < VOLUME_FROM_DAY ? count : Math.round(count * dayVolume(day));
}

interface Order {
  row: WarehouseRow;
  refund: WarehouseRow | null;
  customer: SimUser;
  product: ShopProduct;
  placedAt: number;
}

function orderFor(day: number, n: number, now: number): Order | null {
  const id = `ord_${day}_${String(n).padStart(2, "0")}`;
  const dayStart = day * DAY_MS;
  const placedAt = day < VOLUME_FROM_DAY
    ? dayStart + Math.floor(hashUnit(`time:${id}`) * DAY_MS)
    : busyMoment(dayStart, dayStart + DAY_MS - 1, "America/Chicago", (draw) => hashUnit(`time:${id}:${draw}`));
  if (placedAt > now) return null;

  const week = Math.floor(placedAt / WEEK_MS) - between(`week:${id}`, 0, COHORT_WEEKS - 1);
  const customer = regularUser(week, between(`customer:${id}`, 1, regularsIn(week)));
  const product = SHOP_PRODUCTS[between(`product:${id}`, 0, SHOP_PRODUCTS.length - 1)];
  const quantity = hashUnit(`quantity:${id}`) < 0.75 ? 1 : between(`extra:${id}`, 2, 4);
  const amount = cents(product.price * quantity);

  const shippedAt = placedAt + between(`ship:${id}`, 6, 48) * 3_600_000;
  const deliveredAt = shippedAt + between(`deliver:${id}`, 1, 5) * DAY_MS;
  const refundedAt = hashUnit(`refund:${id}`) < 0.06 ? deliveredAt + between(`refundAfter:${id}`, 1, 7) * DAY_MS : Infinity;
  const [status, changedAt] =
    now >= refundedAt ? ["refunded", refundedAt] as const
    : now >= deliveredAt ? ["delivered", deliveredAt] as const
    : now >= shippedAt ? ["shipped", shippedAt] as const
    : ["placed", placedAt] as const;

  return {
    customer,
    product,
    placedAt,
    row: {
      id,
      customer_id: customer.distinctId,
      product_id: product.id,
      quantity,
      unit_price: product.price,
      amount,
      currency: "USD",
      status,
      shipped_at: now >= shippedAt ? iso(shippedAt) : null,
      delivered_at: now >= deliveredAt ? iso(deliveredAt) : null,
      created_at: iso(placedAt),
      updated_at: iso(changedAt),
    },
    refund: status === "refunded"
      ? {
          id: `ref_${id.slice(4)}`,
          order_id: id,
          customer_id: customer.distinctId,
          amount,
          currency: "USD",
          reason: ["wrong_size", "arrived_damaged", "changed_mind", "too_spiky"][between(`reason:${id}`, 0, 3)],
          created_at: iso(refundedAt),
          updated_at: iso(refundedAt),
        }
      : null,
  };
}

/** Orders placed on one UTC day, counted from 1970, as they stood at `now`. */
export function ordersPlacedOn(day: number, now: number): Order[] {
  return Array.from({ length: orderCount(day) }, (_, i) => orderFor(day, i + 1, now)).filter((order) => order !== null);
}

function ordersUpTo(now: number): Order[] {
  const today = Math.floor(now / DAY_MS);
  return Array.from({ length: ORDER_DAYS }, (_, i) => ordersPlacedOn(today - ORDER_DAYS + 1 + i, now)).flat();
}

/** When customers got animal names. PostHog re-imports a row only when `updated_at` moves. */
const RENAMED_AT = Date.UTC(2027, 0, 1, 19);

/** Everyone who can appear on an order, so no order points at a missing customer. */
function customers(now: number): WarehouseRow[] {
  const lastWeek = Math.floor(now / WEEK_MS);
  const firstWeek = Math.floor((Math.floor(now / DAY_MS) - ORDER_DAYS + 1) * DAY_MS / WEEK_MS) - COHORT_WEEKS + 1;
  const rows: WarehouseRow[] = [];
  for (let week = firstWeek; week <= lastWeek; week++) {
    for (let n = 1; n <= regularsIn(week); n++) {
      const { distinctId, personProps } = regularUser(week, n);
      rows.push({
        id: distinctId,
        distinct_id: distinctId,
        email: String(personProps.email),
        plan: String(personProps.plan),
        company_key: companyOf(distinctId).key,
        created_at: iso(week * WEEK_MS),
        updated_at: iso(now < RENAMED_AT ? week * WEEK_MS : Math.max(week * WEEK_MS, RENAMED_AT)),
      });
    }
  }
  return rows;
}

function products(now: number): WarehouseRow[] {
  const today = Math.floor(now / DAY_MS);
  return SHOP_PRODUCTS.map(({ id, name, category, price }) => ({
    id,
    name,
    category,
    price,
    unit_cost: cents(price * (0.3 + hashUnit(`cost:${id}`) * 0.3)),
    stock: between(`stock:${id}:${today}`, 0, 240),
    created_at: "2026-01-05T09:00:00.000Z",
    // Stock is counted once a day.
    updated_at: iso(today * DAY_MS),
  }));
}

function invoices(now: number): WarehouseRow[] {
  const { year, month } = { year: new Date(now).getUTCFullYear(), month: new Date(now).getUTCMonth() };
  const rows: WarehouseRow[] = [];
  for (let monthsAgo = INVOICE_MONTHS - 1; monthsAgo >= 0; monthsAgo--) {
    const issuedAt = Date.UTC(year, month - monthsAgo, 1);
    const period = iso(issuedAt).slice(0, 7);
    for (const company of COMPANIES) {
      const id = `inv_${period}_${company.key}`;
      const paidAt = issuedAt + between(`paid:${id}`, 1, 28) * DAY_MS;
      const paid = now >= paidAt;
      const seats = Math.max(1, Math.round(company.employees * (0.4 + hashUnit(`seats:${id}`) * 0.2)));
      rows.push({
        id,
        company_key: company.key,
        company_name: company.name,
        period,
        plan: company.plan,
        seats,
        amount: PLAN_PRICE[company.plan] + seats * 4,
        currency: "USD",
        status: paid ? "paid" : "open",
        paid_at: paid ? iso(paidAt) : null,
        created_at: iso(issuedAt),
        updated_at: iso(paid ? paidAt : issuedAt),
      });
    }
  }
  return rows;
}

const TABLES = {
  customers,
  orders: (now: number) => ordersUpTo(now).map((o) => o.row),
  refunds: (now: number) => ordersUpTo(now).flatMap((o) => o.refund ?? []),
  products,
  invoices,
};

export type WarehouseTable = keyof typeof TABLES;

export function isWarehouseTable(name: string): name is WarehouseTable {
  return Object.hasOwn(TABLES, name);
}

/** A table's rows as they stood at `now`, oldest change first. */
export function warehouseRows(table: WarehouseTable, now: number, updatedSince = -Infinity): WarehouseRow[] {
  return TABLES[table](now)
    .filter((row) => Date.parse(row.updated_at) >= updatedSince)
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.id.localeCompare(b.id));
}
