"use client";

import { useCallback } from "react";
import { usePosthog } from "@/contexts/PosthogContext";
import { BatchSendError, runScenario, type ScenarioResult } from "@/lib/scenarios/run";
import type { OptionValue, Scenario } from "@/lib/scenarios/types";
import type { TimingMode } from "@/lib/timing";

export interface TourSettings {
  userCount: number;
  timingMode: TimingMode;
  /** Options left out keep their defaults. */
  options?: Record<string, OptionValue>;
}

/** Run a tour from the browser. One tour and "Send all" share it, so both leave the same trail. */
export function useTourRunner() {
  const { config, captureEvent, addLog } = usePosthog();

  return useCallback(
    async (scenario: Scenario, settings: TourSettings, onProgress?: (percent: number, label: string) => void): Promise<ScenarioResult> => {
      captureEvent("pasture_tour_started", { tour: scenario.id, user_count: settings.userCount, timing_mode: settings.timingMode });
      const result = await runScenario(scenario, { ...settings, target: config, siteUrl: window.location.origin, source: "tour", onProgress });
      captureEvent("pasture_tour_completed", { tour: scenario.id, events_sent: result.totalEvents, skipped: Boolean(result.skipped) });
      // One local entry, so the Event Log shows the run without a line per simulated event.
      addLog({
        type: "tour",
        name: `${scenario.label} tour summary`,
        properties: { total_events: result.totalEvents, events_by_name: result.eventCounts, telemetry: result.telemetry, skipped: result.skipped },
      });
      return result;
    },
    [config, captureEvent, addLog]
  );
}

export function describeSendError(err: unknown): string {
  const partial = err instanceof BatchSendError && err.sentEvents > 0 ? ` ${err.sentEvents} of ${err.totalEvents} events arrived first.` : "";
  return `${(err as Error).message}.${partial}`;
}
