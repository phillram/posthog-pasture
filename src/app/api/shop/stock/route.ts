import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Stock levels for the demo shop. One call in eight fails, so replays show a failed request. */
export async function GET() {
  if (Math.random() < 0.125) {
    return NextResponse.json({ error: "Warehouse did not answer" }, { status: 503 });
  }
  return NextResponse.json({ inStock: true, left: Math.floor(Math.random() * 40) + 1 });
}
