import { NextResponse } from "next/server";
import { isWarehouseTable, warehouseRows } from "@/lib/warehouse";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 500;

/** One page of a made-up table, in the shape PostHog's Custom REST source reads. */
export async function GET(request: Request, { params }: { params: Promise<{ table: string }> }) {
  const { table } = await params;
  if (!isWarehouseTable(table)) {
    return NextResponse.json({ error: "Unknown table" }, { status: 404 });
  }

  const url = new URL(request.url);
  const since = url.searchParams.get("updated_since");
  const sinceMs = since ? Date.parse(since) : -Infinity;
  const offset = Number(url.searchParams.get("offset") ?? 0);
  // Later pages reuse the first page's time. Orders change status as time
  // passes, which would move rows between pages.
  const now = Date.now();
  const asOf = Number(url.searchParams.get("as_of") ?? now);
  if (Number.isNaN(sinceMs) || !Number.isInteger(offset) || offset < 0 || !Number.isInteger(asOf) || asOf < 0 || asOf > now) {
    return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  }

  const rows = warehouseRows(table, asOf, sinceMs);
  const nextOffset = offset + PAGE_SIZE;
  if (nextOffset < rows.length) {
    url.searchParams.set("offset", String(nextOffset));
    url.searchParams.set("as_of", String(asOf));
  }
  return NextResponse.json({
    data: rows.slice(offset, nextOffset),
    next: nextOffset < rows.length ? url.toString() : null,
  });
}
