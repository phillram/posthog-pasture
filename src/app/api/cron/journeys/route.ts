// Vercel cron endpoint. Triggered daily by the schedule in `vercel.json`.
// Setup, env vars, and how to disable are documented in this folder's README.

import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/cronAuth";
import { CRON_JOURNEY_CONFIG } from "./config";
import { runJourneyCron } from "./runner";

export const dynamic = "force-dynamic";
// Journey runs can be slow when /flags is rate-limited — give them more room.
export const maxDuration = 60;

export async function GET(request: Request) {
  const auth = authorizeCron(request, "journeys");
  if ("denied" in auth) return auth.denied;

  try {
    const result = await runJourneyCron({ ...auth.target, config: CRON_JOURNEY_CONFIG });
    return NextResponse.json({ ok: true, ranAt: new Date().toISOString(), ...result });
  } catch (err) {
    console.error("[cron/journeys] runner failed:", err);
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
