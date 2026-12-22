"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Navbar from "@/components/Navbar";
import { usePosthog } from "@/contexts/PosthogContext";
import { useRequireConnection } from "@/hooks/useRequireConnection";
import { defaultOptions, findScenario } from "@/lib/scenarios";
import { BatchSendError, runScenario, type ScenarioResult } from "@/lib/scenarios/run";
import type { OptionValue, Scenario, ScenarioOption } from "@/lib/scenarios/types";
import { simulatedPersonsUrl } from "@/lib/simulatedUsers";
import { TIMING_MODES, type TimingMode } from "@/lib/timing";

const STEPS = ["What you'll send", "Shape the data", "People and timing", "Review"] as const;

const PRIMARY = "py-2.5 px-5 bg-cyan hover:bg-cyan-hover text-black font-semibold rounded-lg text-sm transition-colors disabled:opacity-50";
const SECONDARY = "py-2.5 px-5 bg-cyan/10 hover:bg-cyan/20 text-cyan border border-cyan/30 rounded-lg text-sm transition-colors";
const PANEL = "bg-card border border-cyan/30 rounded-xl p-6";

function chip(active: boolean): string {
  return `px-3 py-2 rounded-lg text-sm border transition-colors ${active ? "bg-cyan border-cyan text-black font-semibold" : "bg-cyan/10 border-cyan/30 text-cyan hover:bg-cyan/20"}`;
}

function NumberField(props: { id: string; value: number; min: number; max: number; unit?: string; presets: number[]; onChange: (n: number) => void }) {
  const { id, value, min, max, unit, presets, onChange } = props;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <input id={id} type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, parseInt(e.target.value, 10) || min)))} className="w-24 px-3 py-2 bg-input-bg border border-cyan/30 rounded-lg text-foreground text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan" />
      {unit && <span className="text-muted text-sm mr-2">{unit}</span>}
      {presets.map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} className={chip(value === n)}>{n}</button>
      ))}
    </div>
  );
}

function OptionField({ option, value, onChange }: { option: ScenarioOption; value: OptionValue; onChange: (v: OptionValue) => void }) {
  const id = `option-${option.id}`;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-foreground text-sm font-medium">{option.label}</label>
      <p className="text-muted text-xs">{option.help}</p>
      {option.type === "number" && <NumberField id={id} value={Number(value)} min={option.min} max={option.max} unit={option.unit} presets={option.presets} onChange={onChange} />}
      {option.type === "select" && (
        <select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} className="px-3 py-2 bg-input-bg border border-cyan/30 rounded-lg text-foreground text-sm">
          {option.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      )}
      {option.type === "toggle" && <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-cyan" />}
    </div>
  );
}

function shownValue(option: ScenarioOption, value: OptionValue): string {
  if (option.type === "toggle") return value ? "On" : "Off";
  if (option.type === "select") return option.choices.find((c) => c.value === value)?.label ?? String(value);
  return `${value}${option.unit === "%" ? "%" : option.unit ? ` ${option.unit}` : ""}`;
}

function Results({ scenario, result, appHost, personsUrl }: { scenario: Scenario; result: ScenarioResult; appHost: string; personsUrl: string }) {
  if (result.skipped) {
    return <div className="bg-warning/10 border border-warning/30 rounded-xl p-5 text-warning text-sm">Nothing was sent. {result.skipped}</div>;
  }
  const rows = result.telemetry
    ? ([["Log lines", result.telemetry.logs], ["Trace spans", result.telemetry.spans], ["Metric data points", result.telemetry.metrics]] as const)
    : Object.entries(result.eventCounts).sort((a, b) => b[1] - a[1]);
  const most = Math.max(1, ...rows.map(([, count]) => count));
  return (
    <>
      <section className={PANEL}>
        <h2 className="text-foreground font-semibold mb-4">
          {result.telemetry ? "Sent to PostHog" : `Sent ${result.totalEvents.toLocaleString()} events to PostHog`}
        </h2>
        <ul className="space-y-2">
          {rows.map(([name, count]) => (
            <li key={name} className="text-sm">
              <div className="flex justify-between text-foreground"><span className="font-mono text-xs">{name}</span><span>{count.toLocaleString()}</span></div>
              <div className="h-1.5 bg-input-bg rounded-full mt-1"><div className="h-full bg-cyan rounded-full" style={{ width: `${(count / most) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      </section>
      <section className={PANEL}>
        <h2 className="text-foreground font-semibold mb-1">See it in PostHog</h2>
        <p className="text-muted text-sm mb-4">New data can take a minute or two to show up.</p>
        <div className="flex gap-2 flex-wrap">
          {scenario.destinations.map((d) => <a key={d.path} href={`${appHost}${d.path}`} target="_blank" rel="noopener noreferrer" className={SECONDARY}>{d.label}</a>)}
          {!result.telemetry && <a href={personsUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY}>People from tours</a>}
        </div>
      </section>
      {result.samples.length > 0 && (
        <section className={PANEL}>
          <h2 className="text-foreground font-semibold mb-3">One example of each event</h2>
          {result.samples.map((event) => (
            <details key={event.event} className="border-t border-border py-2">
              <summary className="cursor-pointer text-cyan text-sm font-mono">{event.event}</summary>
              <pre className="text-xs text-foreground/80 bg-input-bg rounded-lg p-3 mt-2 overflow-x-auto max-h-80">{JSON.stringify(event, null, 2)}</pre>
            </details>
          ))}
        </section>
      )}
    </>
  );
}

function TourWizard({ scenario }: { scenario: Scenario }) {
  const { config, isInitialized, captureEvent } = usePosthog();
  const [step, setStep] = useState(0);
  const [options, setOptions] = useState(() => defaultOptions(scenario));
  const [userCount, setUserCount] = useState(scenario.defaultUsers);
  const [timingMode, setTimingMode] = useState<TimingMode>("1d");
  const [progress, setProgress] = useState<{ percent: number; label: string } | null>(null);
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [error, setError] = useState("");

  const appHost = config.apiHost.includes("eu.") ? "https://eu.posthog.com" : "https://us.posthog.com";
  // These two decide their own dates, so the timing question would do nothing.
  const ownsTiming = scenario.id === "retention" || scenario.id === "telemetry";

  const send = async () => {
    setError("");
    setResult(null);
    setProgress({ percent: 0, label: "Starting" });
    captureEvent("pasture_tour_started", { tour: scenario.id, user_count: userCount, timing_mode: timingMode });
    try {
      const sent = await runScenario(scenario, {
        target: config, userCount, timingMode, options, siteUrl: window.location.origin, source: "tour",
        onProgress: (percent, label) => setProgress({ percent, label }),
      });
      setResult(sent);
      captureEvent("pasture_tour_completed", { tour: scenario.id, events_sent: sent.totalEvents, skipped: Boolean(sent.skipped) });
    } catch (err) {
      const partial = err instanceof BatchSendError && err.sentEvents > 0 ? ` ${err.sentEvents} of ${err.totalEvents} events arrived first.` : "";
      setError(`${(err as Error).message}.${partial}`);
    } finally {
      setProgress(null);
    }
  };

  return (
    <main className="max-w-3xl mx-auto p-6 space-y-6">
      <div>
        <Link href="/tours" className="text-cyan text-sm">← All tours</Link>
        <h1 className="text-2xl font-bold text-foreground mt-2">{scenario.emoji} {scenario.label}</h1>
        <p className="text-muted text-sm">{scenario.description}</p>
      </div>

      {!result && !progress && (
        <>
          <ol className="flex gap-2 flex-wrap">
            {STEPS.map((name, i) => (
              <li key={name}>
                <button onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined} className={chip(i === step)}>{i + 1}. {name}</button>
              </li>
            ))}
          </ol>

          <section className={PANEL}>
            {step === 0 && <ul className="space-y-3 text-foreground text-sm list-disc pl-5">{scenario.sends.map((line) => <li key={line}>{line}</li>)}</ul>}
            {step === 1 && (
              <div className="space-y-6">
                {scenario.options.map((option) => (
                  <OptionField key={option.id} option={option} value={options[option.id]} onChange={(value) => setOptions((all) => ({ ...all, [option.id]: value }))} />
                ))}
              </div>
            )}
            {step === 2 && (
              <div className="space-y-6">
                <div className="space-y-2">
                  <label htmlFor="user-count" className="block text-foreground text-sm font-medium">Simulated people</label>
                  <p className="text-muted text-xs">Up to {scenario.maxUsers}. Your own session isn&apos;t touched.</p>
                  <NumberField id="user-count" value={userCount} min={1} max={scenario.maxUsers} presets={[10, 25, 50, 100].filter((n) => n <= scenario.maxUsers)} onChange={setUserCount} />
                </div>
                {ownsTiming ? (
                  <p className="text-muted text-sm">{scenario.id === "retention" ? "Visits are spread over the days of history you picked." : "Telemetry covers the past day, because PostHog doesn't accept older logs."}</p>
                ) : (
                  <fieldset className="space-y-2">
                    <legend className="text-foreground text-sm font-medium">When it happened</legend>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {TIMING_MODES.map((mode) => (
                        <button key={mode.id} type="button" aria-pressed={timingMode === mode.id} onClick={() => setTimingMode(mode.id)} className={`${chip(timingMode === mode.id)} text-left`}>
                          <span className="block">{mode.label}</span><span className="block text-xs opacity-80">{mode.description}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
              </div>
            )}
            {step === 3 && (
              <dl className="grid grid-cols-2 gap-4 text-sm">
                {scenario.options.map((option) => (
                  <div key={option.id}><dt className="text-muted text-xs">{option.label}</dt><dd className="text-foreground">{shownValue(option, options[option.id])}</dd></div>
                ))}
                <div><dt className="text-muted text-xs">Simulated people</dt><dd className="text-foreground">{userCount}</dd></div>
                {!ownsTiming && <div><dt className="text-muted text-xs">When it happened</dt><dd className="text-foreground">{TIMING_MODES.find((m) => m.id === timingMode)?.label}</dd></div>}
              </dl>
            )}
          </section>

          {error && <div role="alert" className="bg-error/10 border border-error/30 rounded-xl p-4 text-error text-sm">Couldn&apos;t send everything. {error}</div>}

          <div className="flex justify-between">
            {step > 0 ? <button onClick={() => setStep(step - 1)} className={SECONDARY}>Back</button> : <span />}
            {step < STEPS.length - 1 ? <button onClick={() => setStep(step + 1)} className={PRIMARY}>Next</button> : <button onClick={send} disabled={!isInitialized} className={PRIMARY}>Send data</button>}
          </div>
        </>
      )}

      {progress && (
        <section role="status" className={`${PANEL} space-y-3`}>
          <div className="flex justify-between text-sm text-foreground"><span>{progress.label}</span><span>{progress.percent}%</span></div>
          <div className="h-3 bg-input-bg rounded-full overflow-hidden"><div className="h-full bg-cyan transition-all" style={{ width: `${progress.percent}%` }} /></div>
        </section>
      )}

      {result && (
        <>
          <Results scenario={scenario} result={result} appHost={appHost} personsUrl={simulatedPersonsUrl(config.apiHost, "pasture_tour")} />
          <button onClick={() => { setResult(null); setStep(1); }} className={SECONDARY}>Change settings and run again</button>
        </>
      )}
    </main>
  );
}

export default function TourPage() {
  const ready = useRequireConnection();
  const scenario = findScenario(useParams<{ id: string }>().id);
  if (!ready) return null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      {scenario ? <TourWizard scenario={scenario} /> : (
        <main className="max-w-3xl mx-auto p-6 text-foreground">There&apos;s no tour here. <Link href="/tours" className="text-cyan underline">See all tours</Link></main>
      )}
    </div>
  );
}
