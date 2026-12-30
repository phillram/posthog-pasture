import { BatchSendError, fetchFlagsForUsers, sendEventBatch, sendOtlp, sendSupportTicket, type PosthogTarget } from "../posthogIngest";
import { buildPersonProps, generateUsername, randomProfilePreset } from "../simulatedUsers";
import type { TimingMode } from "../timing";
import { defaultOptions } from "./index";
import { fetchRemote } from "./remote";
import type { OptionValue, RemoteConfig, ResultTable, Scenario, ScenarioOutput } from "./types";

export interface ScenarioRunOptions {
  target: PosthogTarget;
  userCount: number;
  timingMode: TimingMode;
  options?: Record<string, OptionValue>;
  siteUrl: string;
  source: "tour" | "cron";
  onProgress?: (percent: number, label: string) => void;
}

export interface ScenarioResult {
  id: string;
  eventCounts: Record<string, number>;
  totalEvents: number;
  telemetry: { logs: number; spans: number; metrics: number } | null;
  tickets: number;
  skipped: string | null;
  tables: ResultTable[];
  /** One event of each kind, for the "what was sent" view. */
  samples: ScenarioOutput["events"];
}

/** Generate and send one scenario. The Tours page and the daily cron both use this. */
export async function runScenario(scenario: Scenario, run: ScenarioRunOptions): Promise<ScenarioResult> {
  const { target, onProgress } = run;
  const now = Date.now();
  const users = Array.from({ length: run.userCount }, (_, i) => {
    const distinctId = generateUsername(i);
    return { distinctId, personProps: buildPersonProps(randomProfilePreset(), distinctId), flags: {} };
  });

  if (scenario.needsFlags) {
    const flags = await fetchFlagsForUsers(users.map((u) => u.distinctId), target, (done, total) =>
      onProgress?.(Math.round((done / total) * 40), `Reading flags (${done}/${total})`)
    );
    flags.forEach((values, i) => (users[i].flags = values));
  }

  const remote: RemoteConfig = { surveys: [], tours: [], earlyAccessFeatures: [], supportToken: null };
  if (scenario.needsRemote) {
    onProgress?.(10, "Reading your project's setup");
    Object.assign(remote, await fetchRemote(scenario.needsRemote, target));
  }

  onProgress?.(45, "Building events");
  const output = scenario.build({
    now,
    timingMode: run.timingMode,
    users,
    options: { ...defaultOptions(scenario), ...run.options },
    remote,
    siteUrl: run.siteUrl,
    tags: { pasture_tour_id: scenario.id, ...(run.source === "cron" ? { pasture_cron: true } : {}) },
  });

  if (output.events.length > 0) {
    await sendEventBatch(output.events as unknown as Record<string, unknown>[], target, (sent, total) =>
      onProgress?.(50 + Math.round((sent / total) * 45), `Sending events (${sent}/${total})`)
    );
  }
  if (output.otlp) {
    onProgress?.(95, "Sending logs, traces and metrics");
    await Promise.all([
      sendOtlp("logs", { resourceLogs: output.otlp.logs }, target),
      sendOtlp("traces", { resourceSpans: output.otlp.spans }, target),
      sendOtlp("metrics", { resourceMetrics: output.otlp.metrics }, target),
    ]);
  }
  if (output.support) {
    const { token, tickets } = output.support;
    for (const [i, ticket] of tickets.entries()) {
      onProgress?.(95, `Opening tickets (${i + 1}/${tickets.length})`);
      await sendSupportTicket(ticket, token, target);
    }
  }
  onProgress?.(100, "Done");

  const eventCounts: Record<string, number> = {};
  const samples: ScenarioOutput["events"] = [];
  for (const event of output.events) {
    if (!eventCounts[event.event]) samples.push(event);
    eventCounts[event.event] = (eventCounts[event.event] ?? 0) + 1;
  }
  return {
    id: scenario.id,
    eventCounts,
    totalEvents: output.events.length,
    telemetry: output.otlp?.counts ?? null,
    tickets: output.support?.tickets.length ?? 0,
    skipped: output.skipped ?? null,
    tables: output.tables ?? [],
    samples,
  };
}

export { BatchSendError };
