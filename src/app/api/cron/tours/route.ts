// Runs every tour once a day with the sizes in each scenario's `daily` field,
// more on busy days and fewer at weekends.
// Setup, env vars, and how to turn it off are in this folder's README.
//
// `?only=errors,ai` runs a subset, for testing by hand.

import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/cronAuth";
import { SCENARIOS, dailyUsers } from "@/lib/scenarios";
import { runScenario } from "@/lib/scenarios/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const auth = authorizeCron(request, "tours");
  if ("denied" in auth) return auth.denied;

  const url = new URL(request.url);
  const only = url.searchParams.get("only")?.split(",");
  const scenarios = only ? SCENARIOS.filter((s) => only.includes(s.id)) : SCENARIOS;
  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const siteUrl = productionHost ? `https://${productionHost}` : url.origin;

  const now = Date.now();
  // Settled, not all: one product being down should not cost the others a day.
  const settled = await Promise.allSettled(
    scenarios.map((scenario) =>
      runScenario(scenario, {
        target: auth.target,
        userCount: dailyUsers(scenario, now),
        options: scenario.daily.options,
        timingMode: "1d",
        siteUrl,
        source: "cron",
      })
    )
  );

  const results = settled.map((outcome, i) => {
    const id = scenarios[i].id;
    if (outcome.status === "rejected") {
      console.error(`[cron/tours] ${id} failed:`, outcome.reason);
      return { id, error: (outcome.reason as Error).message };
    }
    const { totalEvents, telemetry, tickets, skipped } = outcome.value;
    if (skipped) console.warn(`[cron/tours] ${id} skipped: ${skipped}`);
    return { id, totalEvents, telemetry, tickets, skipped };
  });
  const ok = results.every((r) => !("error" in r));
  return NextResponse.json({ ok, ranAt: new Date().toISOString(), results }, { status: ok ? 200 : 500 });
}
