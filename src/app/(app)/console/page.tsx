"use client";

import { useState } from "react";
import { usePosthog } from "@/contexts/PosthogContext";
import ToastStack from "@/components/ToastStack";
import { useToast } from "@/hooks/useToast";
import NotConnectedNotice from "@/components/NotConnectedNotice";
import HedgehogGif from "@/components/HedgehogGif";

// Upper bound on the sandbox result that goes into an event property.
const MAX_CAPTURED_RESULT_CHARS = 500;

export default function ConsolePage() {
  const { captureEvent, captureException, addLog } = usePosthog();

  // JS Utilities form
  const [jsCode, setJsCode] = useState("document.title");
  const [jsResult, setJsResult] = useState("");
  const [sendJsResult, setSendJsResult] = useState(false);

  // PostHog Console
  const [phCommand, setPhCommand] = useState("posthog.capture('test_event', { source: 'console' })");
  const [phHistory, setPhHistory] = useState<{ command: string; result: string; isError: boolean }[]>([]);

  // Toast notifications
  const { toasts, showToast } = useToast();

  const handleRunJs = () => {
    if (!jsCode.trim()) return;
    try {
      const result = new Function(`return (${jsCode})`)();
      const output = typeof result === "object" ? JSON.stringify(result, null, 2) : String(result);
      setJsResult(output);
      // The result can hold anything the expression reaches, including cookies
      // and localStorage. Send it to PostHog only when the person asks for it,
      // and cap the length so one expression cannot write a huge property.
      captureEvent("pasture_js_executed", {
        code: jsCode,
        success: true,
        ...(sendJsResult ? { result: output.slice(0, MAX_CAPTURED_RESULT_CHARS) } : {}),
      });
      showToast("Code executed");
    } catch (e) {
      const errMsg = (e as Error).message;
      setJsResult(`Error: ${errMsg}`);
      captureException({
        message: errMsg,
        type: (e as Error).name,
        source: "JS Sandbox",
      });
      showToast(`JS Error: ${errMsg}`, "error");
    }
  };

  const handlePhCommand = async () => {
    if (!phCommand.trim()) return;
    try {
      const posthogMod = await import("posthog-js");
      const posthogRef = posthogMod.default;
      const fn = new Function("posthog", `return ${phCommand}`);
      const result = fn(posthogRef);
      const output =
        result === undefined
          ? "undefined"
          : typeof result === "object"
            ? JSON.stringify(result, null, 2)
            : String(result);
      setPhHistory((prev) => [{ command: phCommand, result: output, isError: false }, ...prev.slice(0, 49)]);
      addLog({ type: "event", name: "Console Command", properties: { command: phCommand, result: output } });
      showToast("Command executed");
    } catch (e) {
      setPhHistory((prev) => [
        { command: phCommand, result: (e as Error).message, isError: true },
        ...prev.slice(0, 49),
      ]);
      addLog({
        type: "error",
        name: "Console Command Error",
        properties: { command: phCommand, error: (e as Error).message },
      });
      showToast(`Error: ${(e as Error).message}`, "error");
    }
  };

  return (
    <>
      <main className="max-w-5xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Console</h1>
            <p className="text-muted text-sm">Run posthog-js commands or any JavaScript expression in this page.</p>
          </div>
          <HedgehogGif index={0} size="sm" />
        </div>

        <NotConnectedNotice />

        {/* PostHog Console */}
        <div className="bg-card border border-cyan/30 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-foreground">PostHog commands</h2>
              <p className="text-muted text-xs mt-1">
                Run posthog-js commands directly, just like in the browser console. Use{" "}
                <code className="bg-input-bg px-1.5 py-0.5 rounded text-cyan font-mono text-xs">posthog</code> as
                the reference.
              </p>
            </div>
            <a
              href="https://posthog.com/docs/libraries/js"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 py-1.5 px-4 bg-cyan/20 hover:bg-cyan/30 text-cyan font-medium rounded-lg transition-colors text-xs"
            >
              JS Docs &rarr;
            </a>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <textarea
                value={phCommand}
                onChange={(e) => setPhCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handlePhCommand();
                  }
                }}
                rows={3}
                placeholder="posthog.capture('my_event', { key: 'value' })"
                className="w-full px-4 py-2.5 bg-input-bg border border-border rounded-lg text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-cyan text-sm font-mono pr-28"
              />
              <kbd className="absolute bottom-2.5 right-2.5 pointer-events-none inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-background border border-border rounded text-xs text-muted font-sans select-none">
                <span>⌘</span>
                <span>↵</span>
              </kbd>
            </div>
            <div className="flex gap-2 items-center">
              <button
                onClick={handlePhCommand}
                className="py-2.5 px-4 bg-cyan hover:bg-cyan-hover text-white font-medium rounded-lg transition-colors text-sm"
              >
                Execute
              </button>
              <button
                onClick={() => {
                  setPhHistory([]);
                  showToast("History cleared", "info");
                }}
                className="ml-auto py-2.5 px-4 bg-muted/20 hover:bg-muted/30 text-muted font-medium rounded-lg transition-colors text-sm"
              >
                Clear History
              </button>
            </div>
          </div>

          {/* Quick Commands */}
          <div className="space-y-2">
            <p className="text-xs text-muted font-semibold">Quick Commands:</p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "capture", code: "posthog.capture('test_event', { source: 'console' })" },
                { label: "identify", code: "posthog.identify('user_123', { email: 'user@example.com' })" },
                { label: "reset", code: "posthog.reset()" },
                { label: "getDistinctId", code: "posthog.get_distinct_id()" },
                { label: "getFeatureFlag", code: "posthog.getFeatureFlag('my-flag')" },
                { label: "isFeatureEnabled", code: "posthog.isFeatureEnabled('my-flag')" },
                { label: "reloadFlags", code: "posthog.reloadFeatureFlags()" },
                { label: "setPersonProps", code: "posthog.setPersonProperties({ plan: 'premium' })" },
                { label: "group", code: "posthog.group('company', 'company_id', { name: 'Acme' })" },
                { label: "register", code: "posthog.register({ app_version: '2.0' })" },
                { label: "unregister", code: "posthog.unregister('app_version')" },
                { label: "opt_out", code: "posthog.opt_out_capturing()" },
                { label: "opt_in", code: "posthog.opt_in_capturing()" },
                { label: "startRecording", code: "posthog.startSessionRecording()" },
                { label: "stopRecording", code: "posthog.stopSessionRecording()" },
                { label: "$pageview", code: "posthog.capture('$pageview')" },
                { label: "alias", code: "posthog.alias('new_id')" },
                { label: "getSessionId", code: "posthog.get_session_id()" },
              ].map((cmd) => (
                <button
                  key={cmd.label}
                  onClick={() => {
                    setPhCommand(cmd.code);
                    showToast(`"${cmd.label}" loaded`, "info");
                  }}
                  className="px-2 py-1 bg-cyan/10 hover:bg-cyan/20 text-cyan text-xs rounded transition-colors font-mono"
                >
                  {cmd.label}
                </button>
              ))}
            </div>
          </div>

          {/* Command Reference */}
          <details className="group">
            <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-foreground transition-colors">
              Command Reference &amp; Documentation
            </summary>
            <div className="mt-3 space-y-3 text-xs text-muted">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-input-bg rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">Event Capture</p>
                  <code className="block text-cyan/80">posthog.capture(event, properties?)</code>
                  <code className="block text-cyan/80">posthog.capture(&apos;$pageview&apos;)</code>
                  <code className="block text-cyan/80">posthog.capture(&apos;$pageleave&apos;)</code>
                  <code className="block text-cyan/80">
                    posthog.capture(&apos;$screen&apos;, &#123; $screen_name &#125;)
                  </code>
                </div>
                <div className="bg-input-bg rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">Identity</p>
                  <code className="block text-cyan/80">posthog.identify(distinctId, props?)</code>
                  <code className="block text-cyan/80">posthog.alias(alias, distinctId?)</code>
                  <code className="block text-cyan/80">posthog.reset()</code>
                  <code className="block text-cyan/80">posthog.get_distinct_id()</code>
                </div>
                <div className="bg-input-bg rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">Person &amp; Group</p>
                  <code className="block text-cyan/80">posthog.setPersonProperties(props)</code>
                  <code className="block text-cyan/80">posthog.setPersonPropertiesForFlags(props)</code>
                  <code className="block text-cyan/80">posthog.group(type, key, props?)</code>
                </div>
                <div className="bg-input-bg rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">Feature Flags</p>
                  <code className="block text-cyan/80">posthog.isFeatureEnabled(key)</code>
                  <code className="block text-cyan/80">posthog.getFeatureFlag(key)</code>
                  <code className="block text-cyan/80">posthog.reloadFeatureFlags()</code>
                </div>
                <div className="bg-input-bg rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">Super Properties</p>
                  <code className="block text-cyan/80">posthog.register(props)</code>
                  <code className="block text-cyan/80">posthog.register_once(props)</code>
                  <code className="block text-cyan/80">posthog.unregister(key)</code>
                </div>
                <div className="bg-input-bg rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">Privacy &amp; Recording</p>
                  <code className="block text-cyan/80">posthog.opt_in_capturing()</code>
                  <code className="block text-cyan/80">posthog.opt_out_capturing()</code>
                  <code className="block text-cyan/80">posthog.has_opted_out_capturing()</code>
                  <code className="block text-cyan/80">posthog.startSessionRecording()</code>
                  <code className="block text-cyan/80">posthog.stopSessionRecording()</code>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <a
                  href="https://posthog.com/docs/libraries/js"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan hover:text-cyan-hover transition-colors underline"
                >
                  posthog-js Documentation
                </a>
                <a
                  href="https://posthog.com/docs/api"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan hover:text-cyan-hover transition-colors underline"
                >
                  PostHog API Reference
                </a>
                <a
                  href="https://posthog.com/docs/data/events"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan hover:text-cyan-hover transition-colors underline"
                >
                  Event Types Guide
                </a>
              </div>
            </div>
          </details>

          {/* History */}
          {phHistory.length > 0 && (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              <p className="text-xs text-muted font-semibold">History:</p>
              {phHistory.map((entry, i) => (
                <div
                  key={i}
                  className={`bg-input-bg rounded-lg p-3 border ${entry.isError ? "border-error/30" : "border-border/50"}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <code className="text-xs text-muted font-mono truncate flex-1">{entry.command}</code>
                    <button
                      onClick={() => {
                        setPhCommand(entry.command);
                        showToast("Command loaded", "info");
                      }}
                      className="ml-2 text-xs text-cyan hover:text-cyan-hover transition-colors shrink-0"
                    >
                      Reuse
                    </button>
                  </div>
                  <pre
                    className={`text-xs font-mono overflow-x-auto ${entry.isError ? "text-error" : "text-foreground/80"}`}
                  >
                    {entry.result}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* JS Sandbox */}
        <div className="bg-card border border-cyan/30 rounded-xl p-6">
          <h2 className="text-base font-semibold text-foreground mb-3">JavaScript expressions</h2>
          <p className="text-muted text-xs mb-3">
            Run JavaScript expressions. Each run sends a{" "}
            <code className="bg-input-bg px-1 rounded font-mono">pasture_js_executed</code> event with the code.
            Errors are captured as exceptions.
          </p>
          <div className="flex items-start gap-3 px-3 py-2.5 mb-3 bg-input-bg border border-border rounded-lg">
            <button
              type="button"
              role="switch"
              aria-checked={sendJsResult}
              onClick={() => setSendJsResult((v) => !v)}
              className={`relative mt-0.5 shrink-0 w-10 h-5 rounded-full transition-colors ${sendJsResult ? "bg-warning" : "bg-muted/30"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform ${sendJsResult ? "translate-x-5" : "translate-x-0"}`}
              />
            </button>
            <div>
              <p className="text-sm font-medium text-foreground">Also send the result to PostHog</p>
              <p className="text-xs text-muted mt-0.5">
                Off by default. An expression can read cookies or localStorage, and the result becomes a permanent
                event property in your project. The first {MAX_CAPTURED_RESULT_CHARS} characters are sent.
              </p>
            </div>
          </div>
          <div className="space-y-3">
            <textarea
              value={jsCode}
              onChange={(e) => setJsCode(e.target.value)}
              rows={3}
              placeholder="document.title"
              className="w-full px-4 py-2.5 bg-input-bg border border-border rounded-lg text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-cyan text-sm font-mono"
            />
            <button
              onClick={handleRunJs}
              className="w-full py-2.5 bg-cyan hover:bg-cyan-hover text-white font-medium rounded-lg transition-colors text-sm"
            >
              Run & Capture
            </button>
            {jsResult && (
              <pre className="px-4 py-3 bg-input-bg border border-border rounded-lg text-xs font-mono text-foreground/80 overflow-x-auto max-h-40 overflow-y-auto">
                {jsResult}
              </pre>
            )}
            <div className="space-y-1">
              <p className="text-xs text-muted font-semibold">Quick snippets:</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: "Location",
                    code: "JSON.stringify({href: location.href, host: location.host, path: location.pathname})",
                  },
                  { label: "localStorage keys", code: "Object.keys(localStorage)" },
                  { label: "User agent", code: "navigator.userAgent" },
                  { label: "Screen size", code: 'window.screen.width + "x" + window.screen.height' },
                  { label: "Time on page", code: 'performance.now().toFixed(2) + "ms"' },
                  { label: "Cookies", code: 'document.cookie || "(no cookies)"' },
                  { label: "Online?", code: "navigator.onLine" },
                  { label: "Language", code: "navigator.language" },
                  { label: "Memory", code: "navigator.deviceMemory ? navigator.deviceMemory + 'GB' : 'N/A'" },
                  { label: "Timezone", code: "Intl.DateTimeFormat().resolvedOptions().timeZone" },
                  { label: "Color depth", code: "screen.colorDepth + '-bit'" },
                  { label: "Touch?", code: "'ontouchstart' in window" },
                ].map((s) => (
                  <button
                    key={s.label}
                    onClick={() => {
                      setJsCode(s.code);
                      setJsResult("");
                      showToast(`"${s.label}" loaded`, "info");
                    }}
                    className="px-2 py-1 bg-cyan/10 hover:bg-cyan/20 text-cyan text-xs rounded transition-colors"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      <ToastStack toasts={toasts} />
    </>
  );
}
