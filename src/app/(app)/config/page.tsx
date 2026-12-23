"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePosthog } from "@/contexts/PosthogContext";
import HedgehogGif from "@/components/HedgehogGif";
import Toggle from "@/components/Toggle";
import ApiHostField, { US_CLOUD_HOST } from "@/components/ApiHostField";

export default function ConfigPage() {
  const {
    config,
    isInitialized,
    updateConfig,
    resetConfig,
    initPosthog,
    optIn,
    optOut,
    isOptedOut,
    consentStatus,
    exceptionAutocapture,
    setExceptionAutocapture,
  } = usePosthog();
  const router = useRouter();

  const [apiKey, setApiKey] = useState(config.apiKey);
  const [apiHost, setApiHost] = useState(config.apiHost);

  // The context loads the saved config after mount, so the form fields have to
  // follow it once it arrives.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setApiKey(config.apiKey);
    setApiHost(config.apiHost);
  }, [config]);

  const connectionChanged = apiKey.trim() !== config.apiKey || apiHost.trim() !== config.apiHost;

  const handleSaveConnection = () => {
    if (apiKey.trim()) {
      initPosthog(apiKey.trim(), apiHost.trim());
    }
  };

  const handleFullReset = () => {
    if (!window.confirm("Disconnect PostHog and clear your API key, settings and event log from this browser? Data already in PostHog stays there.")) return;
    resetConfig();
    setApiKey("");
    setApiHost(US_CLOUD_HOST);
    router.push("/");
  };

  const settings = [
    { label: "Autocapture", help: "Clicks, inputs and form submissions", checked: config.autocapture, onChange: (on: boolean) => updateConfig({ autocapture: on }) },
    { label: "Pageviews", help: "A $pageview event on every page load", checked: config.capturePageview, onChange: (on: boolean) => updateConfig({ capturePageview: on }) },
    { label: "Page leaves", help: "A $pageleave event when you leave a page", checked: config.capturePageleave, onChange: (on: boolean) => updateConfig({ capturePageleave: on }) },
    { label: "Exceptions", help: "Uncaught errors and unhandled rejections", checked: exceptionAutocapture, onChange: setExceptionAutocapture },
    { label: "Session recording", help: "Let this browser be recorded, if your project has session replay on", checked: !config.disableSessionRecording, onChange: (on: boolean) => updateConfig({ disableSessionRecording: !on }) },
  ];

  return (
    <>
      <main className="max-w-4xl mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">PostHog Configuration</h1>
            <p className="text-muted text-sm">Manage your PostHog connection and settings</p>
          </div>
          <HedgehogGif index={3} size="sm" />
        </div>

        {/* Connection Settings */}
        <section className="bg-card border border-border rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Connection</h2>
          <div className="flex items-center gap-3 mb-4">
            <div className={`w-3 h-3 rounded-full ${isInitialized ? "bg-success animate-pulse" : "bg-error"}`} />
            <span className="text-sm text-foreground">{isInitialized ? "Connected" : "Not Connected"}</span>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-2">Project API Key</label>
            <input
              type="text"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="phc_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
              className="w-full px-4 py-2.5 bg-input-bg border border-border rounded-lg text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-primary text-sm font-mono"
            />
          </div>

          <ApiHostField value={apiHost} onChange={setApiHost} />

          {isInitialized && connectionChanged && (
            <p className="text-warning text-xs">
              The SDK cannot switch projects in place, so Pasture reloads the page to connect to this one. Your event
              log survives the reload.
            </p>
          )}

          {(connectionChanged || !isInitialized) && (
            <button
              onClick={handleSaveConnection}
              disabled={!apiKey.trim()}
              className="w-full py-3 bg-primary hover:bg-primary-hover text-white font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isInitialized ? "Save & reconnect" : "Connect"}
            </button>
          )}
        </section>

        {/* Capture Settings */}
        <section className="bg-card border border-border rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Capture Settings</h2>
          <p className="text-muted text-xs">Each change reaches the SDK right away. No reconnect, no page reload.</p>

          {settings.map(({ label, help, checked, onChange }) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2 border-b border-border/50 last:border-0">
              <div>
                <span className="text-sm font-medium text-foreground">{label}</span>
                <p className="text-xs text-muted">{help}</p>
              </div>
              <Toggle checked={checked} onChange={onChange} label={label} />
            </div>
          ))}
        </section>

        {/* Opt In/Out */}
        <section className="bg-card border border-border rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Privacy & Consent</h2>
          <div className="flex items-center gap-3 mb-2">
            <div className={`w-3 h-3 rounded-full ${isOptedOut ? "bg-error" : "bg-success"}`} />
            <span className="text-sm text-foreground">
              {isOptedOut ? "Opted out. This browser sends no events." : "Opted in. This browser sends events."}
            </span>
          </div>
          <p className="text-xs text-muted">
            PostHog records consent separately from the opt-out flag. It reads{" "}
            <span className="font-mono text-foreground">{consentStatus}</span> right now — &quot;pending&quot; until
            someone chooses.
          </p>
          <div className="flex gap-3">
            <button
              onClick={optIn}
              className="flex-1 py-2.5 px-4 bg-success/20 hover:bg-success/30 text-success font-medium rounded-lg transition-colors text-sm"
            >
              Opt In
            </button>
            <button
              onClick={optOut}
              className="flex-1 py-2.5 px-4 bg-error/20 hover:bg-error/30 text-error font-medium rounded-lg transition-colors text-sm"
            >
              Opt Out
            </button>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="bg-card border border-error/30 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-error">Danger Zone</h2>

          <div className="flex items-center justify-between py-3">
            <div>
              <span className="text-sm font-medium text-foreground">Full Reset</span>
              <p className="text-xs text-muted">Disconnect PostHog and clear the API key, settings and event log from this browser</p>
            </div>
            <button
              onClick={handleFullReset}
              className="py-2.5 px-4 bg-error hover:bg-error-hover text-white font-medium rounded-lg transition-colors text-sm"
            >
              Reset Everything
            </button>
          </div>
        </section>
      </main>
    </>
  );
}
