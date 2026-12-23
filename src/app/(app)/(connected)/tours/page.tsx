"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import HedgehogGif from "@/components/HedgehogGif";
import { usePosthog } from "@/contexts/PosthogContext";
import { describeSendError, useTourRunner } from "@/hooks/useTourRunner";
import { SCENARIOS } from "@/lib/scenarios";

type RunStatus = { state: "waiting" | "running" | "sent" | "skipped" | "failed"; detail: string };

const STATUS_COLOR: Record<RunStatus["state"], string> = {
  waiting: "text-muted",
  running: "text-cyan",
  sent: "text-success",
  skipped: "text-warning",
  failed: "text-error",
};

interface TourCardProps {
  href: string;
  emoji: string;
  label: string;
  description: string;
  children?: ReactNode;
}

function TourCard({ href, emoji, label, description, children }: TourCardProps) {
  return (
    <Link href={href} className="bg-card hover:bg-card-hover border border-cyan/30 rounded-xl p-5 transition-colors block">
      <h2 className="text-foreground font-semibold">{emoji} {label}</h2>
      <p className="text-muted text-sm mt-1">{description}</p>
      {children}
    </Link>
  );
}

export default function ToursPage() {
  const { isInitialized } = usePosthog();
  const runTour = useTourRunner();
  const [statuses, setStatuses] = useState<Record<string, RunStatus>>({});
  const [running, setRunning] = useState(false);

  const runAll = async () => {
    setRunning(true);
    const update = (id: string, status: RunStatus) => setStatuses((all) => ({ ...all, [id]: status }));
    SCENARIOS.forEach((s) => update(s.id, { state: "waiting", detail: "Waiting" }));
    for (const scenario of SCENARIOS) {
      update(scenario.id, { state: "running", detail: "Starting" });
      try {
        const result = await runTour(scenario, { userCount: scenario.defaultUsers, timingMode: "1d" }, (_, label) =>
          update(scenario.id, { state: "running", detail: label })
        );
        const records = result.telemetry ? result.telemetry.logs + result.telemetry.spans + result.telemetry.metrics : 0;
        update(
          scenario.id,
          result.skipped
            ? { state: "skipped", detail: result.skipped }
            : { state: "sent", detail: records ? `Sent ${records} logs, spans and data points` : `Sent ${result.totalEvents} events` }
        );
      } catch (err) {
        update(scenario.id, { state: "failed", detail: describeSendError(err) });
      }
    }
    setRunning(false);
  };

  return (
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
            <TourCard key={scenario.id} href={`/tours/${scenario.id}`} emoji={scenario.emoji} label={scenario.label} description={scenario.description}>
              {status && <p role="status" className={`text-xs mt-3 ${STATUS_COLOR[status.state]}`}>{status.detail}</p>}
            </TourCard>
          );
        })}
        <TourCard href="/tours/replays" emoji="🎬" label="Session replay" description="Watch a visitor use the demo shop, and get a real recording of it.">
          <p className="text-muted text-xs mt-3">Records in this browser, so Send all leaves it out.</p>
        </TourCard>
      </div>
    </main>
  );
}
