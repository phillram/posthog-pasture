import posthog, { type PostHogInterface } from "posthog-js";
import type { AddLog, EventLogEntry, PosthogConfig } from "./types";

// High-frequency and autocaptured events stay out of the local Event Log so it
// stays readable. They're still sent to PostHog as normal.
const SKIP_LOG_EVENTS = new Set(["$$heatmap", "$web_vitals", "web_vitals", "$pageview", "$pageleave", "$autocapture", "$rageclick"]);

function logType(event: string): EventLogEntry["type"] {
  if (event === "$exception") return "error";
  if (event === "$identify" || event === "$create_alias") return "identify";
  if (event === "$set" || event === "$set_once") return "person";
  if (event === "$groupidentify") return "group";
  if (event === "$feature_flag_called") return "flag";
  if (event.startsWith("pasture_tour_")) return "tour";
  return "event";
}

interface SdkHandlers {
  addLog: AddLog;
  onRequestError: (status: number, message: string) => void;
  onLoaded: (ph: PostHogInterface) => void;
}

/** Start posthog-js. It ignores a second call until the page reloads. */
export function startSdk(config: PosthogConfig, { addLog, onRequestError, onLoaded }: SdkHandlers): void {
  posthog.init(config.apiKey, {
    api_host: config.apiHost || "https://us.i.posthog.com",
    autocapture: config.autocapture,
    capture_pageview: config.capturePageview,
    capture_pageleave: config.capturePageleave,
    debug: true,
    disable_session_recording: config.disableSessionRecording,
    // Always create a person profile so setPersonProperties propagates even
    // before identify() — otherwise the default 'identified_only' silently
    // drops $set events on anonymous sessions.
    person_profiles: "always",
    // No-code (web) experiments are disabled by default in posthog-js.
    // This sandbox needs them enabled so the Experiments UI can run.
    disable_web_experiments: false,
    // The daily replay job visits in headless Chrome, and posthog-js drops
    // every event from a browser it takes for a bot.
    opt_out_useragent_filter: true,
    // The Errors page only exercises manual captureException() calls. Turn
    // on real uncaught-error/unhandled-rejection autocapture too, since
    // that's a PostHog feature this sandbox should also let you test.
    capture_exceptions: true,
    // This is a sandbox — flush events as fast as the SDK allows (minimum 250ms)
    // so captures show up in PostHog's UI with minimal delay. Default is 3s.
    request_queue_config: { flush_interval_ms: 250 },
    // Single source of truth for the local Event Log. Every event the SDK
    // captures flows through here, so the log mirrors what's actually being
    // sent to PostHog rather than only the events fired through our wrappers.
    before_send: (event) => {
      if (event && !SKIP_LOG_EVENTS.has(event.event)) {
        addLog({ type: logType(event.event), name: event.event, properties: event.properties });
      }
      return event;
    },
    // Surface PostHog network failures in the event log and as an error. This
    // only fires on real errors so it won't spam the log with every capture.
    on_request_error: (err) => {
      const status = typeof err === "object" && err && "statusCode" in err ? Number(err.statusCode) : 0;
      const message =
        typeof err === "object" && err && "text" in err && err.text
          ? String(err.text)
          : typeof err === "object" && err && "error" in err
            ? String(err.error)
            : "Unknown error";
      addLog({ type: "error", name: `PostHog request failed${status ? ` (${status})` : ""}`, properties: { status, message } });
      onRequestError(status, message);
    },
    loaded: onLoaded,
  });
  (window as unknown as Record<string, unknown>).posthog = posthog;
}
