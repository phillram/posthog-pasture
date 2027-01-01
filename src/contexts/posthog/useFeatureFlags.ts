import { useCallback, useRef, useState } from "react";
import posthog, { type PostHogInterface } from "posthog-js";
import type { AddLog } from "./types";

type FlagValues = Record<string, boolean | string>;

const LOAD_TIMEOUT_MS = 8000;

// posthog-js keeps client-side flag overrides in its own persistence store
// under this key. Reading it back is what lets the UI survive a page reload
// without a second, drifting copy of the same state.
const OVERRIDE_PERSISTENCE_KEY = "$override_feature_flags";

function readStoredFlagOverrides(): FlagValues {
  const props = (posthog as unknown as { persistence?: { props?: Record<string, unknown> } }).persistence?.props;
  const stored = props?.[OVERRIDE_PERSISTENCE_KEY];
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  const result: FlagValues = {};
  for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
    if (typeof value === "boolean" || typeof value === "string") result[key] = value;
  }
  return result;
}

/** Flag values, overrides, and whether PostHog answered. */
export function useFeatureFlags(isInitialized: boolean, addLog: AddLog, reportError: (status: number, message: string) => void) {
  const [featureFlags, setFeatureFlags] = useState<FlagValues>({});
  const [flagsReady, setFlagsReady] = useState(false);
  const [flagsFailed, setFlagsFailed] = useState(false);
  const [flagOverrides, setFlagOverrides] = useState<FlagValues>({});
  // When true, the next onFeatureFlags callback will fire $feature_flag_called for each flag
  const fireFlagEventsRef = useRef(false);
  // When true, the next onFeatureFlags callback will log a "Feature Flags
  // Ready" entry to the local Event Log. Callers arm this before a
  // deliberate flag fetch (login, Reload Flags click) so passive reloads —
  // initial page hydration, override toggles, identify side-effects — stay
  // quiet.
  const logFlagsReadyRef = useRef(false);
  // Watchdog for the initial /flags request — posthog-js's on_request_error
  // only fires on HTTP >= 400, so silent network failures (ad blockers, CORS,
  // offline) leave us with no visible error. If flags don't arrive in time,
  // we surface that as an event-log error ourselves.
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopWatchdog = useCallback(() => {
    if (watchdogRef.current) clearTimeout(watchdogRef.current);
    watchdogRef.current = null;
  }, []);

  /** Follow the SDK's flags. Call once, when the SDK loads. */
  const subscribeToFlags = useCallback(
    (ph: PostHogInterface) => {
      ph.onFeatureFlags((_flags, variants, context) => {
        // Also called when the request fails, for example in an ad blocker.
        const failed = Boolean(context?.errorsLoading) && Object.keys(variants).length === 0;
        // Only fire $feature_flag_called events when explicitly requested
        // (e.g. when the user logs in with "Apply feature flags" enabled)
        if (fireFlagEventsRef.current) {
          Object.entries(variants).forEach(([key, value]) =>
            ph.capture("$feature_flag_called", { $feature_flag: key, $feature_flag_response: value })
          );
          fireFlagEventsRef.current = false;
        }
        setFeatureFlags(variants);
        setFlagsReady(true);
        setFlagsFailed(failed);
        stopWatchdog();
        if (logFlagsReadyRef.current) {
          logFlagsReadyRef.current = false;
          if (!failed) addLog({ type: "flag", name: "Feature Flags Ready", properties: variants });
        }
      });
    },
    [addLog, stopWatchdog]
  );

  /** Call right after the SDK starts. */
  const waitForFlags = useCallback(
    (host: string) => {
      setFlagOverrides(readStoredFlagOverrides());
      stopWatchdog();
      watchdogRef.current = setTimeout(() => {
        watchdogRef.current = null;
        const message =
          "Feature flags didn't load — likely blocked by an ad blocker, CORS, or network error. Check the browser DevTools Network tab for the /flags request.";
        addLog({ type: "error", name: "Feature flags request failed silently", properties: { status: 0, message, host } });
        reportError(0, message);
        // Release every consumer that waits on flagsReady. A blocked /flags
        // request must not lock the app out of the pages that explain the block.
        setFlagsFailed(true);
        setFlagsReady(true);
      }, LOAD_TIMEOUT_MS);
    },
    [addLog, reportError, stopWatchdog]
  );

  // Arm the next onFeatureFlags callback to add a "Feature Flags Ready" entry
  // to the local Event Log. Used by deliberate user actions (login, Reload
  // Flags click) so passive flag re-evaluations don't spam the log.
  const armFlagsReadyLog = useCallback(() => {
    logFlagsReadyRef.current = true;
  }, []);

  /** Drop the previous project's flags, and announce the new one's. */
  const expectNewFlags = useCallback(() => {
    setFlagsReady(false);
    setFlagsFailed(false);
    setFeatureFlags({});
    armFlagsReadyLog();
  }, [armFlagsReadyLog]);

  const getFlagPayload = useCallback(
    (key: string): unknown => (isInitialized ? posthog.getFeatureFlagPayload(key) : undefined),
    [isInitialized]
  );

  const reloadFeatureFlags = useCallback(() => {
    if (!isInitialized) return;
    posthog.reloadFeatureFlags();
  }, [isInitialized]);

  // Like reloadFeatureFlags but also fires $feature_flag_called for each flag
  const reloadFeatureFlagsAndCapture = useCallback(() => {
    if (!isInitialized) return;
    fireFlagEventsRef.current = true;
    posthog.reloadFeatureFlags();
  }, [isInitialized]);

  // posthog-js stores the override map as one value, so every call has to send
  // the complete map. Sending a single key wipes every other override.
  const setFlagOverride = useCallback(
    (key: string, value: boolean | string) => {
      if (!isInitialized) return;
      setFlagOverrides((prev) => {
        const next = { ...prev, [key]: value };
        posthog.featureFlags.overrideFeatureFlags({ flags: next });
        return next;
      });
      addLog({ type: "flag", name: `Flag Override: ${key}`, properties: { flag: key, value } });
    },
    [isInitialized, addLog]
  );

  const clearFlagOverrides = useCallback(() => {
    if (!isInitialized) return;
    posthog.featureFlags.overrideFeatureFlags(false);
    setFlagOverrides({});
    addLog({ type: "flag", name: "All Flag Overrides Cleared" });
  }, [isInitialized, addLog]);

  // Properties used only to evaluate flags. They never become person
  // properties, so they are the way to test targeting without writing to the
  // person. The second argument reloads flags so the effect is visible.
  const setPersonPropertiesForFlags = useCallback(
    (properties: Record<string, unknown>) => {
      if (!isInitialized) return;
      posthog.setPersonPropertiesForFlags(properties, true);
      addLog({ type: "flag", name: "Flag Person Properties Set", properties });
    },
    [isInitialized, addLog]
  );

  return {
    subscribeToFlags,
    waitForFlags,
    expectNewFlags,
    featureFlags,
    flagsReady,
    flagsFailed,
    flagOverrides,
    getFlagPayload,
    reloadFeatureFlags,
    reloadFeatureFlagsAndCapture,
    armFlagsReadyLog,
    setFlagOverride,
    clearFlagOverrides,
    setPersonPropertiesForFlags,
  };
}
