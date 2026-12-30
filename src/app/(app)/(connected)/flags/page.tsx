"use client";

import { useState } from "react";
import { usePosthog } from "@/contexts/PosthogContext";
import HedgehogGif from "@/components/HedgehogGif";
import ToastStack from "@/components/ToastStack";
import { useToast } from "@/hooks/useToast";
import { posthogAppUrl } from "@/lib/posthogApp";

// GIF URLs for each flag variant
const GIFS = {
  spin: "https://media1.giphy.com/media/v1.Y2lkPTc5MGI3NjExcnFhd2Y2NjlyazY0dHduNWphZHMxN3A0bnA5b3l3Mjhha2Q2c2Q1bSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/oNGwPFSB1GPwebIFnb/giphy.gif",
  dance: {
    sonic:
      "https://media0.giphy.com/media/v1.Y2lkPTc5MGI3NjExb3lqaDZlb3U1aGlwaDh1dThvY2V4bG1jNDlnemRtdzljNDl2MDQwNyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/ng2FnI4Mg33bOqGaFO/giphy.gif",
    cgi: "https://media4.giphy.com/media/v1.Y2lkPTc5MGI3NjExaDV4YnI0bXNtM2EzNGNkYTRueGYzdzg1ajMwbzlqMWQxYW9kcThlZCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/EWIiv7izSd4J51tntS/giphy.gif",
    triple:
      "https://media4.giphy.com/media/v1.Y2lkPTc5MGI3NjExaHV4Y3BpemFhdGhzOGd5NjlvdGd2NWJyNDU4aDhycXN1bGU1ZGZzbiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/26u47KZgV82BHdXgc/giphy.gif",
  },
  action: {
    run: "https://media1.giphy.com/media/v1.Y2lkPTc5MGI3NjExNm40bjEyMHpqYmc1ZGhyd3h2ZDVzNWRrdHYzd3llYXNzeWlmYW43cyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3ohrysN9ge0eqKphCM/giphy.gif",
    sleep:
      "https://media3.giphy.com/media/v1.Y2lkPTc5MGI3NjExZXR1OXhsczFyc3JpOGRtYWkxNWd1b2VqM3FldXc0eWJmZGZ0MHc2YiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/mZtd62JFmSz4z7eU1W/giphy.gif",
    swim: "https://media0.giphy.com/media/v1.Y2lkPTc5MGI3NjExeHJ4NDk4b3QyaHJwamp5dHMzNmlmZTRqdHNqbzZ2czF6d21lMGhwciZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/yzvVXSvrg7JxC/giphy.gif",
  },
};

interface HogFlag {
  key: string;
  label: string;
  help: string;
  /** The GIF for each value the flag can have. */
  gifs: { value: true | string; label: string; url: string }[];
}

const HOG_FLAGS: HogFlag[] = [
  { key: "hog-spin", label: "Hog Spin", help: "Boolean flag. Turn it on to see a spinning hedgehog.", gifs: [{ value: true, label: "On", url: GIFS.spin }] },
  {
    key: "hog-dance",
    label: "Hog Dance",
    help: "Multivariate flag. Pick a dance style for the hedgehog.",
    gifs: [
      { value: "sonic", label: "Sonic", url: GIFS.dance.sonic },
      { value: "cgi", label: "CGI", url: GIFS.dance.cgi },
      { value: "triple", label: "Triple", url: GIFS.dance.triple },
    ],
  },
  {
    key: "hog-action",
    label: "Hog Action",
    help: "Multivariate flag. Choose what the hedgehog does.",
    gifs: [
      { value: "run", label: "Run", url: GIFS.action.run },
      { value: "sleep", label: "Sleep", url: GIFS.action.sleep },
      { value: "swim", label: "Swim", url: GIFS.action.swim },
    ],
  },
];

/** The value the "Switch" button moves to. PostHog doesn't tell the browser which variants a flag has, so other flags try the usual two. */
function nextVariant(key: string, current: string): string {
  const variants = HOG_FLAGS.find((flag) => flag.key === key)?.gifs.map((gif) => String(gif.value)) ?? ["control", "test"];
  return variants[(variants.indexOf(current) + 1) % variants.length];
}

function HogCard({ flag, value, loading, onPick }: { flag: HogFlag; value: boolean | string | undefined; loading: boolean; onPick: (value: boolean | string) => void }) {
  const shown = flag.gifs.find((gif) => gif.value === value);
  const choices = [...flag.gifs, { value: false as const, label: "Off" }];
  return (
    <div className="bg-card border border-border rounded-xl p-6 flex flex-col items-center text-center">
      <div className="w-32 h-32 mb-4 rounded-lg overflow-hidden flex items-center justify-center bg-input-bg border border-border">
        {shown && !loading ? (
          // Plain <img> on purpose. next/image sends a GIF through the optimizer,
          // and the optimizer removes the animation.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown.url} alt={`${flag.label}: ${shown.label}`} className="w-32 h-32 rounded-lg object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-2 text-muted">
            <span className={`text-4xl ${loading ? "animate-pulse" : "opacity-30"}`}>🦔</span>
            <span className="text-xs">{loading ? "Loading" : "Off"}</span>
          </div>
        )}
      </div>
      <h3 className="text-sm font-semibold text-foreground mb-1">{flag.label}</h3>
      <p className="text-xs text-muted mb-2">{flag.help}</p>
      <code className="text-xs font-mono text-muted/80 bg-input-bg px-2 py-1 rounded mb-4">{flag.key}</code>
      <div className="flex gap-1.5 w-full mt-auto">
        {choices.map((choice) => {
          const picked = choice.value === false ? !shown : choice === shown;
          return (
            <button
              key={choice.label}
              aria-pressed={picked}
              onClick={() => onPick(choice.value)}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${picked ? "bg-product text-black" : "bg-product/20 hover:bg-product/30 text-product"}`}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function FlagsPage() {
  const {
    featureFlags,
    flagsReady,
    flagsFailed,
    reloadFeatureFlags,
    armFlagsReadyLog,
    isInitialized,
    config,
    flagOverrides,
    setFlagOverride,
    clearFlagOverrides,
    getFlagPayload,
  } = usePosthog();

  const { toasts, showToast } = useToast();
  const [search, setSearch] = useState("");

  // ── Override helpers ──
  // The context owns the override map, because posthog-js stores it as one
  // value. Sending a single key would wipe every other override.

  const overrideFlag = (key: string, value: boolean | string) => {
    setFlagOverride(key, value);
    showToast(`"${key}" set to ${String(value)}`);
  };

  const toggleProjectFlag = (key: string, currentValue: boolean | string) => {
    const next = typeof currentValue === "boolean" ? !currentValue : nextVariant(key, currentValue);
    setFlagOverride(key, next);
    showToast(`"${key}" ${typeof next === "boolean" ? (next ? "activated" : "deactivated") : `switched to "${next}"`}`);
  };

  // ── Derived data ──

  const allFlags = Object.entries(featureFlags).sort(([a], [b]) => a.localeCompare(b));
  const query = search.trim().toLowerCase();
  const shownFlags = allFlags.filter(([key]) => key.toLowerCase().includes(query));

  const posthogHost = posthogAppUrl(config.apiHost);

  return (
    <>
      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Flags</h1>
            <p className="text-muted text-sm">Toggle feature flags and watch hedgehogs react.</p>
          </div>
          <HedgehogGif index={4} size="sm" />
        </div>

        {flagsFailed && (
          <div className="bg-error/10 border border-error/30 rounded-lg p-4 text-error text-sm">
            PostHog never answered the flag request. An ad blocker, a privacy extension, or a network error is the
            usual cause. Open the browser DevTools Network tab and look for the <code className="font-mono">/flags</code>{" "}
            request.
          </div>
        )}

        {/* ── Hedgehog Feature Flags ── */}
        <section>
          <div className="flex items-center gap-3 mb-4">
            <div className="w-1 h-6 bg-product rounded-full" />
            <h2 className="text-lg font-semibold text-foreground">Hedgehog Feature Flags</h2>
          </div>
          <p className="text-muted text-sm mb-4">
            Each flag controls a different hedgehog. Toggle values to see who appears!
            {!flagsReady && <span className="ml-2 text-product text-xs">(Waiting for flags to load...)</span>}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {HOG_FLAGS.map((flag) => (
              <HogCard
                key={flag.key}
                flag={flag}
                value={featureFlags[flag.key]}
                loading={isInitialized && !flagsReady}
                onPick={(value) => overrideFlag(flag.key, value)}
              />
            ))}
          </div>
        </section>

        {/* ── Your flags ── */}
        <section>
          <div className="flex items-center gap-3 mb-4">
            <div className="w-1 h-6 bg-product rounded-full" />
            <h2 className="text-lg font-semibold text-foreground">Your flags</h2>
          </div>
          <div className="bg-card border border-border rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className="text-muted text-xs">
                The flags that are on for you. PostHog doesn&apos;t send the ones that are off. Changes here only affect this browser.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    clearFlagOverrides();
                    showToast("All overrides cleared", "info");
                  }}
                  disabled={Object.keys(flagOverrides).length === 0}
                  className="py-2.5 px-4 bg-error/20 hover:bg-error/30 text-error font-medium rounded-lg transition-colors text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Clear Overrides
                </button>
                <button
                  onClick={() => {
                    armFlagsReadyLog();
                    reloadFeatureFlags();
                    showToast("Feature flags reloaded");
                  }}
                  className="py-2.5 px-4 bg-product/20 hover:bg-product/30 text-product font-medium rounded-lg transition-colors text-sm"
                >
                  Reload Flags
                </button>
              </div>
            </div>
            {allFlags.length > 0 && (
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${allFlags.length} flags`}
                aria-label="Search flags"
                className="w-full mb-4 px-4 py-2.5 bg-input-bg border border-border rounded-lg text-foreground placeholder-muted text-sm"
              />
            )}
            {shownFlags.length > 0 ? (
              <div className="space-y-2">
                <div className="hidden sm:grid sm:grid-cols-[1fr_7rem_6rem_5rem] items-center gap-4 px-4 pb-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted">
                  <span>Flag</span>
                  <span className="text-center">Current value</span>
                  <span className="text-center">Action</span>
                  <span className="text-center">PostHog</span>
                </div>
                {shownFlags.map(([key, value]) => {
                  const isOverridden = key in flagOverrides;
                  // A flag can carry a JSON payload in PostHog. It is a
                  // separate call from the flag value, so it needs showing.
                  const payload = getFlagPayload(key);
                  return (
                    <div
                      key={key}
                      className={`rounded-lg ${
                        isOverridden
                          ? "bg-warning/5 border border-dashed border-warning/40"
                          : "bg-input-bg border border-border"
                      }`}
                    >
                    <div className="grid grid-cols-3 sm:grid-cols-[1fr_7rem_6rem_5rem] items-center gap-x-4 gap-y-2 px-4 py-2.5">
                      <code className="col-span-3 sm:col-span-1 text-sm font-mono text-foreground truncate" title={key}>{key}</code>
                      <span
                        title={
                          isOverridden
                            ? "Overridden value — original value comes from your PostHog project"
                            : undefined
                        }
                        className={`text-xs font-medium px-2.5 py-1 rounded-full text-center truncate ${
                          isOverridden ? "bg-warning/20 text-warning" : "bg-accent/20 text-accent"
                        }`}
                      >
                        {value === true ? "Enabled" : value === false ? "Disabled" : String(value)}
                      </span>
                      <button
                        onClick={() => toggleProjectFlag(key, value)}
                        className="text-xs font-medium px-3 py-1 rounded-lg transition-colors bg-product/15 hover:bg-product/25 text-product"
                      >
                        {typeof value === "boolean" ? (value ? "Deactivate" : "Activate") : "Switch"}
                      </button>
                      <a
                        href={`${posthogHost}/feature_flags?search=${encodeURIComponent(key)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Opens in PostHog in a new tab"
                        className="inline-flex items-center justify-center gap-1 text-xs font-medium px-3 py-1 rounded-lg transition-colors border border-border hover:border-foreground/40 bg-transparent text-foreground/70 hover:text-foreground"
                      >
                        Peek
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M7 17L17 7M17 7H8M17 7V16" />
                        </svg>
                      </a>
                    </div>
                      {payload !== undefined && payload !== null && (
                        <div className="px-4 pb-3">
                          <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted mb-1">
                            Payload
                          </p>
                          <pre className="text-xs font-mono text-foreground/80 bg-background/60 border border-border rounded p-2 overflow-x-auto">
                            {JSON.stringify(payload, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-muted text-sm text-center py-4">
                {allFlags.length > 0 ? "No flags match." : "No feature flags loaded. Press Reload Flags to fetch them."}
              </p>
            )}
          </div>
        </section>
      </main>

      <ToastStack toasts={toasts} />
    </>
  );
}
