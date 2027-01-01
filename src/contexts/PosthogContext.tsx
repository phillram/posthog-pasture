"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import posthog from "posthog-js";
import { startSdk } from "./posthog/startSdk";
import type { PosthogConfig, PosthogContextType, RequestError } from "./posthog/types";
import { useEventLog } from "./posthog/useEventLog";
import { useFeatureFlags } from "./posthog/useFeatureFlags";
import { usePersonProperties } from "./posthog/usePersonProperties";
import { useSdkCalls } from "./posthog/useSdkCalls";

const defaultConfig: PosthogConfig = {
  apiKey: "",
  apiHost: "https://us.i.posthog.com",
  autocapture: true,
  capturePageview: true,
  capturePageleave: true,
  disableSessionRecording: false,
};

const PosthogContext = createContext<PosthogContextType | null>(null);

/** The connection to a PostHog project. Each other concern has its own file in `./posthog`. */
export function PosthogProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<PosthogConfig>(defaultConfig);
  const [isInitialized, setIsInitialized] = useState(false);
  const [isOptedOut, setIsOptedOut] = useState(false);
  const [consentStatus, setConsentStatus] = useState<PosthogContextType["consentStatus"]>("pending");
  const [lastRequestError, setLastRequestError] = useState<RequestError | null>(null);
  const initRef = useRef(false);
  // The key + host the running SDK instance actually uses. posthog-js ignores a
  // second init() call, so this is the only reliable record of which project
  // events are going to. initPosthog compares against it to decide whether a
  // page reload is needed.
  const activeConnectionRef = useRef<{ apiKey: string; apiHost: string } | null>(null);

  const reportError = useCallback(
    (status: number, message: string) => setLastRequestError({ status, message, at: Date.now() }),
    []
  );

  const { eventLog, addLog, clearEventLog } = useEventLog();
  const { clearLocalPersonProperties, ...person } = usePersonProperties(isInitialized, addLog);
  const { subscribeToFlags, waitForFlags, expectNewFlags, ...flags } = useFeatureFlags(isInitialized, addLog, reportError);
  const sdkCalls = useSdkCalls(isInitialized, addLog);

  // Used by both the mount-time effect and initPosthog, so the two can't drift.
  const connect = useCallback(
    (cfg: PosthogConfig) => {
      startSdk(cfg, { addLog, onRequestError: reportError, onLoaded: subscribeToFlags });
      initRef.current = true;
      activeConnectionRef.current = { apiKey: cfg.apiKey, apiHost: cfg.apiHost };
      // posthog-js persists opt-out and flag overrides, so read both back rather
      // than assuming a fresh state on every page load.
      setIsOptedOut(posthog.has_opted_out_capturing());
      setConsentStatus(posthog.get_explicit_consent_status());
      waitForFlags(cfg.apiHost);
    },
    [addLog, reportError, subscribeToFlags, waitForFlags]
  );

  // Load config from localStorage on mount. This is a client-only read, so it
  // must happen in an effect to stay SSR-safe. The react-hooks/set-state-in-effect
  // rule flags this pattern but it's correct here.
  useEffect(() => {
    const saved = localStorage.getItem("posthog_config");
    if (!saved) return;
    let parsed: PosthogConfig;
    try {
      parsed = { ...defaultConfig, ...JSON.parse(saved) };
    } catch (err) {
      console.warn("Corrupt posthog_config in localStorage, clearing:", err);
      localStorage.removeItem("posthog_config");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfig(parsed);
    if (parsed.apiKey && !initRef.current) {
      connect(parsed);
      setIsInitialized(true);
    }
  }, [connect]);

  const initPosthog = useCallback(
    (apiKey: string, apiHost?: string, redirectTo?: string) => {
      const host = apiHost || config.apiHost || "https://us.i.posthog.com";
      const newConfig: PosthogConfig = { ...config, apiKey, apiHost: host };
      localStorage.setItem("posthog_config", JSON.stringify(newConfig));
      setConfig(newConfig);

      const active = activeConnectionRef.current;
      const sameProject = active?.apiKey === apiKey && active?.apiHost === host;

      if (initRef.current && !sameProject) {
        // posthog-js refuses a second init() on a loaded instance: it logs
        // "Re-initializing is a no-op" and keeps the original token. reset()
        // does not clear that flag either. A full page load is the only way to
        // point the SDK at a different project, so do it rather than leaving
        // the UI claiming a connection the SDK never made.
        addLog({
          type: "config",
          name: "Reconnecting to a different project",
          properties: { apiKey: `${apiKey.slice(0, 8)}...`, apiHost: host },
        });
        window.location.assign(redirectTo ?? window.location.pathname);
        return;
      }

      if (initRef.current) {
        // Same project, already connected. Nothing to re-init.
        setIsInitialized(true);
        if (redirectTo) window.location.assign(redirectTo);
        return;
      }

      expectNewFlags();
      connect(newConfig);
      setIsInitialized(true);
      addLog({
        type: "config",
        name: "PostHog Initialized",
        properties: { apiKey: `${apiKey.slice(0, 8)}...`, apiHost: host },
      });
    },
    [config, addLog, connect, expectNewFlags]
  );

  const updateConfig = useCallback(
    (updates: Partial<PosthogConfig>) => {
      // If apiKey is changing, delegate entirely to initPosthog so we have a
      // single writer for localStorage and a single PostHog re-init path.
      if (updates.apiKey && updates.apiKey !== config.apiKey) {
        const nextHost = updates.apiHost || config.apiHost;
        // Apply any non-key updates first so initPosthog picks them up via `config`.
        const nonKeyUpdates = { ...updates };
        delete nonKeyUpdates.apiKey;
        delete nonKeyUpdates.apiHost;
        if (Object.keys(nonKeyUpdates).length > 0) {
          const merged = { ...config, ...nonKeyUpdates };
          setConfig(merged);
        }
        initPosthog(updates.apiKey, nextHost);
        addLog({ type: "config", name: "Config Updated", properties: updates as Record<string, unknown> });
        return;
      }
      const newConfig = { ...config, ...updates };
      setConfig(newConfig);
      localStorage.setItem("posthog_config", JSON.stringify(newConfig));
      // Push the capture settings into the running SDK. Without this the
      // toggles only ever changed localStorage, so autocapture, pageview
      // capture, pageleave capture, and session recording kept the values
      // they had at init. posthog-js reads all four live, so set_config is
      // enough — no reconnect, no page reload.
      if (initRef.current) {
        posthog.set_config({
          autocapture: newConfig.autocapture,
          capture_pageview: newConfig.capturePageview,
          capture_pageleave: newConfig.capturePageleave,
          disable_session_recording: newConfig.disableSessionRecording,
        });
      }
      addLog({ type: "config", name: "Config Updated", properties: updates as Record<string, unknown> });
    },
    [config, addLog, initPosthog]
  );

  const resetConfig = useCallback(() => {
    if (initRef.current) posthog.reset();
    localStorage.removeItem("posthog_config");
    clearLocalPersonProperties();
    clearEventLog();
    // The loaded SDK keeps its project until the page reloads. Without this, it
    // goes on sending to the old project, even after connecting to a new one.
    window.location.assign(window.location.origin);
  }, [clearLocalPersonProperties, clearEventLog]);

  const optIn = useCallback(() => {
    if (!isInitialized) return;
    // Fires a $opt_in event which the before_send hook already logs.
    posthog.opt_in_capturing();
    setIsOptedOut(false);
    setConsentStatus(posthog.get_explicit_consent_status());
  }, [isInitialized]);

  const optOut = useCallback(() => {
    if (!isInitialized) return;
    posthog.opt_out_capturing();
    setIsOptedOut(true);
    setConsentStatus(posthog.get_explicit_consent_status());
    addLog({ type: "config", name: "Opted Out" });
  }, [isInitialized, addLog]);

  const clearRequestError = useCallback(() => setLastRequestError(null), []);

  return (
    <PosthogContext.Provider
      value={{
        ...person,
        ...flags,
        ...sdkCalls,
        config,
        isInitialized,
        initPosthog,
        updateConfig,
        resetConfig,
        optIn,
        optOut,
        isOptedOut,
        consentStatus,
        eventLog,
        addLog,
        clearEventLog,
        lastRequestError,
        clearRequestError,
      }}
    >
      {children}
    </PosthogContext.Provider>
  );
}

export function usePosthog() {
  const context = useContext(PosthogContext);
  if (!context) throw new Error("usePosthog must be used within PosthogProvider");
  return context;
}
