"use client";

import { useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import HedgehogGif from "@/components/HedgehogGif";
import { usePosthog } from "@/contexts/PosthogContext";
import { useRequireConnection } from "@/hooks/useRequireConnection";
import { SCENARIOS } from "@/lib/scenarios";
import { runScenario } from "@/lib/scenarios/run";

type RunStatus = { state: "waiting" | "running" | "sent" | "skipped" | "failed"; detail: string };

const STATUS_COLOR: Record<RunStatus["state"], string> = {
  waiting: "text-muted",
  running: "text-cyan",
  sent: "text-success",
  skipped: "text-warning",
  failed: "text-error",
};

const EXTRA_TOURS = [
  { href: "/tours/replays", emoji: "🎬", label: "Session replay", description: "Watch a visitor use the demo shop in this browser, and get a real recording of it." },
  { href: "/experiments", emoji: "🧪", label: "One experiment", description: "Pick a single flag, a conversion goal and a lift, and see results per variant." },
  { href: "/journeys", emoji: "🛤️", label: "User journeys", description: "Send users through shopping, sign-up, search and support flows." },
];

const CARD = "bg-card hover:bg-card-hover border border-cyan/30 rounded-xl p-5 transition-colors block";

export default function ToursPage() {
  const ready = useRequireConnection();
  const { config, isInitialized } = usePosthog();
  const [statuses, setStatuses] = useState<Record<string, RunStatus>>({});
  const [running, setRunning] = useState(false);

  if (!ready) return null;

  const runAll = async () => {
    setRunning(true);
    const update = (id: string, status: RunStatus) => setStatuses((all) => ({ ...all, [id]: status }));
    SCENARIOS.forEach((s) => update(s.id, { state: "waiting", detail: "Waiting" }));
    for (const scenario of SCENARIOS) {
      update(scenario.id, { state: "running", detail: "Starting" });
      try {
        const result = await runScenario(scenario, {
          target: config,
          userCount: scenario.defaultUsers,
          timingMode: "1d",
          siteUrl: window.location.origin,
          source: "tour",
          onProgress: (_, label) => update(scenario.id, { state: "running", detail: label }),
        });
        const records = result.telemetry ? result.telemetry.logs + result.telemetry.spans + result.telemetry.metrics : 0;
        update(
          scenario.id,
          result.skipped
            ? { state: "skipped", detail: result.skipped }
            : { state: "sent", detail: records ? `Sent ${records} logs, spans and data points` : `Sent ${result.totalEvents} events` }
        );
      } catch (err) {
        update(scenario.id, { state: "failed", detail: (err as Error).message });
      }
    }
    setRunning(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-5xl mx-auto p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Tours</h1>
            <p className="text-muted text-sm max-w-xl">
              Each tour fills one part of PostHog with realistic data. Pick one to shape the data first, or send them all with the default settings.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={runAll} disabled={running || !isInitialized} className="py-2.5 px-4 bg-cyan hover:bg-cyan-hover text-black font-semibold rounded-lg text-sm transition-colors disabled:opacity-50">
              {running ? "Sending" : `Send all ${SCENARIOS.length}`}
            </button>
            <HedgehogGif index={2} size="sm" />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SCENARIOS.map((scenario) => {
            const status = statuses[scenario.id];
            return (
              <Link key={scenario.id} href={`/tours/${scenario.id}`} className={CARD}>
                <h2 className="text-foreground font-semibold">{scenario.emoji} {scenario.label}</h2>
                <p className="text-muted text-sm mt-1">{scenario.description}</p>
                {status && <p role="status" className={`text-xs mt-3 ${STATUS_COLOR[status.state]}`}>{status.detail}</p>}
              </Link>
            );
          })}
        </div>

        <h2 className="text-lg font-semibold text-foreground">Tours with their own page</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {EXTRA_TOURS.map((tour) => (
            <Link key={tour.href} href={tour.href} className={CARD}>
              <h3 className="text-foreground font-semibold">{tour.emoji} {tour.label}</h3>
              <p className="text-muted text-sm mt-1">{tour.description}</p>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
