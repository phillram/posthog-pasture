import { useCallback, useEffect, useState } from "react";
import posthog from "posthog-js";
import type { AddLog } from "./types";

/** Calls that go straight to posthog-js once it's connected. */
export function useSdkCalls(isInitialized: boolean, addLog: AddLog) {
  // capture_exceptions is on at init, so this mirrors that until it is toggled.
  const [exceptionAutocapture, setExceptionAutocaptureState] = useState(true);
  const [isRecording, setIsRecording] = useState(false);

  // The Event Log entries for these wrappers come from the `before_send` hook
  // configured in startSdk, so we don't double-log here. That hook is
  // also the only path that catches autocaptured events ($autocapture,
  // $pageview, $pageleave, $exception, $set, $feature_flag_called, …).
  const captureEvent = useCallback(
    (eventName: string, properties?: Record<string, unknown>) => {
      if (!isInitialized) return;
      posthog.capture(eventName, properties);
    },
    [isInitialized]
  );

  const captureException = useCallback(
    (opts: { message: string; type?: string; source?: string; lineno?: number; stackTrace?: string }) => {
      if (!isInitialized) return;
      const exType = opts.type || "Error";

      // Create a real Error object so posthog.captureException can extract the stack trace
      const error = new Error(opts.message);
      error.name = exType;
      if (opts.stackTrace) {
        error.stack = opts.stackTrace;
      }

      // Use PostHog's built-in captureException — it handles $exception_list formatting
      posthog.captureException(error, {
        $exception_source: opts.source || "unknown",
        $exception_lineno: opts.lineno || 0,
      });
    },
    [isInitialized]
  );

  const groupIdentify = useCallback(
    (groupType: string, groupKey: string, properties?: Record<string, unknown>) => {
      if (!isInitialized) return;
      posthog.group(groupType, groupKey, properties);
    },
    [isInitialized]
  );

  const capturePageview = useCallback(
    (url?: string) => {
      if (!isInitialized) return;
      posthog.capture("$pageview", url ? { $current_url: url } : undefined);
    },
    [isInitialized]
  );

  const registerSuperProperties = useCallback(
    (properties: Record<string, unknown>) => {
      if (!isInitialized) return;
      posthog.register(properties);
      addLog({ type: "config", name: "Super Properties Registered", properties });
    },
    [isInitialized, addLog]
  );

  const unregisterSuperProperty = useCallback(
    (key: string) => {
      if (!isInitialized) return;
      posthog.unregister(key);
      addLog({ type: "config", name: `Super Property Removed: ${key}` });
    },
    [isInitialized, addLog]
  );

  // Session-scoped super properties. Unlike register(), these clear when the
  // session ends, which is what you want for "campaign this visit came from".
  const registerForSession = useCallback(
    (properties: Record<string, unknown>) => {
      if (!isInitialized) return;
      posthog.register_for_session(properties);
      addLog({ type: "config", name: "Session Properties Registered", properties });
    },
    [isInitialized, addLog]
  );

  const unregisterForSession = useCallback(
    (key: string) => {
      if (!isInitialized) return;
      posthog.unregister_for_session(key);
      addLog({ type: "config", name: `Session Property Removed: ${key}` });
    },
    [isInitialized, addLog]
  );

  const resetGroups = useCallback(() => {
    if (!isInitialized) return;
    posthog.resetGroups();
    addLog({ type: "group", name: "Groups Reset" });
  }, [isInitialized, addLog]);

  const getSessionReplayUrl = useCallback(() => {
    if (!isInitialized) return null;
    // Returns an empty string until a recording has started.
    return posthog.get_session_replay_url({ withTimestamp: true }) || null;
  }, [isInitialized]);

  const setExceptionAutocapture = useCallback(
    (enabled: boolean) => {
      if (!isInitialized) return;
      if (enabled) posthog.startExceptionAutocapture();
      else posthog.stopExceptionAutocapture();
      setExceptionAutocaptureState(enabled);
      addLog({ type: "config", name: `Exception Autocapture ${enabled ? "Started" : "Stopped"}` });
    },
    [isInitialized, addLog]
  );

  const startSessionRecording = useCallback(() => {
    if (!isInitialized) return;
    posthog.startSessionRecording();
    setIsRecording(true);
    addLog({ type: "recording", name: "Session Recording Started" });
  }, [isInitialized, addLog]);

  const stopSessionRecording = useCallback(() => {
    if (!isInitialized) return;
    posthog.stopSessionRecording();
    setIsRecording(false);
    addLog({ type: "recording", name: "Session Recording Stopped" });
  }, [isInitialized, addLog]);

  // Recording also starts by itself when the project has replay on, and
  // posthog-js has no event for that, so ask it.
  useEffect(() => {
    if (!isInitialized) return;
    const timer = setInterval(() => setIsRecording(posthog.sessionRecordingStarted()), 1000);
    return () => clearInterval(timer);
  }, [isInitialized]);

  return {
    captureEvent,
    captureException,
    groupIdentify,
    capturePageview,
    registerSuperProperties,
    unregisterSuperProperty,
    registerForSession,
    unregisterForSession,
    resetGroups,
    getSessionReplayUrl,
    setExceptionAutocapture,
    startSessionRecording,
    stopSessionRecording,
    isRecording,
    exceptionAutocapture,
  };
}
