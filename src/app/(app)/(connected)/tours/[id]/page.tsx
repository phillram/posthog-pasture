"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { usePosthog } from "@/contexts/PosthogContext";
import { describeSendError, useTourRunner } from "@/hooks/useTourRunner";
import { posthogAppUrl } from "@/lib/posthogApp";
import { defaultOptions, findScenario } from "@/lib/scenarios";
import type { ScenarioResult } from "@/lib/scenarios/run";
import type { OptionValue, ResultTable, Scenario, ScenarioOption } from "@/lib/scenarios/types";
import { simulatedPersonsUrl } from "@/lib/simulatedUsers";
import { TIMING_MODES, type TimingMode } from "@/lib/timing";

const PRIMARY = "py-2.5 px-5 bg-product hover:bg-product-hover text-black font-semibold rounded-lg text-sm transition-colors disabled:opacity-50";
const SECONDARY = "py-2.5 px-5 bg-product/10 hover:bg-product/20 text-product border border-product/30 rounded-lg text-sm transition-colors";
const SELECT = "max-w-full px-3 py-2 bg-input-bg border border-product/30 rounded-lg text-foreground text-sm";
const PANEL = "bg-card border border-product/30 rounded-xl p-6";

function chip(active: boolean): string {
  return `px-3 py-2 rounded-lg text-sm border transition-colors ${active ? "bg-product border-product text-black font-semibold" : "bg-product/10 border-product/30 text-product hover:bg-product/20"}`;
}

function NumberField(props: { id: string; value: number; min: number; max: number; unit?: string; presets: number[]; onChange: (n: number) => void }) {
  const { id, value, min, max, unit, presets, onChange } = props;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <input id={id} type="number" min={min} max={max} value={value} onChange={(e) => { const n = parseInt(e.target.value, 10); onChange(Math.max(min, Math.min(max, Number.isNaN(n) ? min : n))); }} className="w-24 px-3 py-2 bg-input-bg border border-product/30 rounded-lg text-foreground text-sm font-mono focus:outline-none focus:ring-2 focus:ring-product" />
      {unit && <span className="text-muted text-sm mr-2">{unit}</span>}
      {presets.map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} className={chip(value === n)}>{n}</button>
      ))}
    </div>
  );
}

function FlagField({ id, option, value, onChange }: { id: string; option: Extract<ScenarioOption, { type: "flag" }>; value: string; onChange: (v: string) => void }) {
  const { featureFlags } = usePosthog();
  const keys = Object.keys(featureFlags).sort();
  const groups = [
    { label: "Flags with variants", keys: keys.filter((key) => typeof featureFlags[key] === "string") },
    { label: "Other flags", keys: keys.filter((key) => typeof featureFlags[key] !== "string") },
  ].filter((group) => group.keys.length > 0);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT}>
      {option.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      {groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.keys.map((key) => <option key={key} value={key}>{key}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

function MultiField({ option, value, onChange }: { option: Extract<ScenarioOption, { type: "multi" }>; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="grid sm:grid-cols-2 gap-2">
      {option.choices.map((choice) => {
        const picked = value.includes(choice.value);
        const isLast = picked && value.length === 1;
        return (
          <button key={choice.value} type="button" aria-pressed={picked} disabled={isLast} title={isLast ? "Pick at least one" : undefined} onClick={() => onChange(picked ? value.filter((v) => v !== choice.value) : [...value, choice.value])} className={`${chip(picked)} text-left`}>
            <span className="block">{choice.label}</span><span className="block text-xs opacity-80">{choice.help}</span>
          </button>
        );
      })}
    </div>
  );
}

function OptionField({ option, value, onChange }: { option: ScenarioOption; value: OptionValue; onChange: (v: OptionValue) => void }) {
  const id = `option-${option.id}`;
  return (
    <div className="space-y-2">
      {option.type === "multi" ? <p className="text-foreground text-sm font-medium">{option.label}</p> : <label htmlFor={id} className="block text-foreground text-sm font-medium">{option.label}</label>}
      <p className="text-muted text-xs">{option.help}</p>
      {option.type === "number" && <NumberField id={id} value={Number(value)} min={option.min} max={option.max} unit={option.unit} presets={option.presets} onChange={onChange} />}
      {option.type === "select" && (
        <select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} className={SELECT}>
          {option.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      )}
      {option.type === "toggle" && <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-product" />}
      {option.type === "multi" && <MultiField option={option} value={value as string[]} onChange={onChange} />}
      {option.type === "flag" && <FlagField id={id} option={option} value={String(value)} onChange={onChange} />}
    </div>
  );
}

function shownValue(option: ScenarioOption, value: OptionValue): string {
  if (option.type === "toggle") return value ? "On" : "Off";
  if (option.type === "multi") return `${(value as string[]).length} of ${option.choices.length}`;
  if (option.type === "select" || option.type === "flag") return option.choices.find((c) => c.value === value)?.label ?? String(value);
  return `${value}${option.unit === "%" ? "%" : option.unit ? ` ${option.unit}` : ""}`;
}

function ResultTableView({ table }: { table: ResultTable }) {
  return (
    <section className={PANEL}>
      <h2 className="text-foreground font-semibold mb-3">{table.title}</h2>
      <div className="overflow-auto max-h-96">
        <table className="w-full text-sm text-foreground">
          <thead className="sticky top-0 bg-card text-muted text-xs">
            <tr>{table.columns.map((name) => <th key={name} className="text-left font-semibold pb-2 pr-4">{name}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i} className="border-t border-border/50">{row.map((cell, j) => <td key={j} className="py-1.5 pr-4 text-xs">{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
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
          {result.telemetry ? "Sent to PostHog" : `Sent ${result.tickets ? `${result.tickets} support tickets and ` : ""}${result.totalEvents.toLocaleString()} events to PostHog`}
        </h2>
        <ul className="space-y-2">
          {rows.map(([name, count]) => (
            <li key={name} className="text-sm">
              <div className="flex justify-between text-foreground"><span className="font-mono text-xs">{name}</span><span>{count.toLocaleString()}</span></div>
              <div className="h-1.5 bg-input-bg rounded-full mt-1"><div className="h-full bg-product rounded-full" style={{ width: `${(count / most) * 100}%` }} /></div>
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
      {result.tables.map((table) => <ResultTableView key={table.title} table={table} />)}
      {result.samples.length > 0 && (
        <section className={PANEL}>
          <h2 className="text-foreground font-semibold mb-3">One example of each event</h2>
          {result.samples.map((event) => (
            <details key={event.event} className="border-t border-border py-2">
              <summary className="cursor-pointer text-product text-sm font-mono">{event.event}</summary>
              <pre className="text-xs text-foreground/80 bg-input-bg rounded-lg p-3 mt-2 overflow-x-auto max-h-80">{JSON.stringify(event, null, 2)}</pre>
            </details>
          ))}
        </section>
      )}
    </>
  );
}

function TourForm({ scenario }: { scenario: Scenario }) {
  const { config, isInitialized } = usePosthog();
  const runTour = useTourRunner();
  const [options, setOptions] = useState(() => defaultOptions(scenario));
  const [userCount, setUserCount] = useState(scenario.defaultUsers);
  const [timingMode, setTimingMode] = useState<TimingMode>("1d");
  const [progress, setProgress] = useState<{ percent: number; label: string } | null>(null);
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [error, setError] = useState("");
  const results = useRef<HTMLDivElement>(null);
  const running = progress !== null;

  useEffect(() => {
    if (result) results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  const send = async () => {
    setError("");
    setResult(null);
    setProgress({ percent: 0, label: "Starting" });
    try {
      setResult(await runTour(scenario, { userCount, timingMode, options }, (percent, label) => setProgress({ percent, label })));
    } catch (err) {
      setError(describeSendError(err));
    } finally {
      setProgress(null);
    }
  };

  const summary = [
    ...scenario.options.map((option) => ({ label: option.label, value: shownValue(option, options[option.id]) })),
    { label: "Simulated people", value: String(userCount) },
    ...(scenario.timingNote ? [] : [{ label: "When it happened", value: TIMING_MODES.find((m) => m.id === timingMode)?.label ?? "" }]),
  ];

  return (
    <main className="max-w-5xl mx-auto p-6 space-y-6">
      <div>
        <Link href="/tours" className="text-product text-sm">← Tours</Link>
        <h1 className="text-2xl font-bold text-foreground mt-2">{scenario.emoji} {scenario.label}</h1>
        <p className="text-muted text-sm">{scenario.description}</p>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem] gap-6 items-start">
        <div className="space-y-6">
          <section className={PANEL}>
            <h2 className="text-foreground font-semibold mb-3">What you&apos;ll send</h2>
            <ul className="space-y-2 text-foreground text-sm list-disc pl-5">{scenario.sends.map((line) => <li key={line}>{line}</li>)}</ul>
          </section>

          <fieldset disabled={running} className="space-y-6 min-w-0 disabled:opacity-60">
            {scenario.options.length > 0 && (
              <section className={`${PANEL} space-y-6`}>
                <h2 className="text-foreground font-semibold">Shape the data</h2>
                {scenario.options.map((option) => (
                  <OptionField key={option.id} option={option} value={options[option.id]} onChange={(value) => setOptions((all) => ({ ...all, [option.id]: value }))} />
                ))}
              </section>
            )}

            <section className={`${PANEL} space-y-6`}>
              <h2 className="text-foreground font-semibold">People and timing</h2>
              <div className="space-y-2">
                <label htmlFor="user-count" className="block text-foreground text-sm font-medium">Simulated people</label>
                <p className="text-muted text-xs">Up to {scenario.maxUsers}. Your own session isn&apos;t touched.</p>
                <NumberField id="user-count" value={userCount} min={1} max={scenario.maxUsers} presets={[10, 25, 50, 100, 200, 500].filter((n) => n <= scenario.maxUsers)} onChange={setUserCount} />
              </div>
              {scenario.timingNote ? (
                <p className="text-muted text-sm">{scenario.timingNote}</p>
              ) : (
                <div role="group" aria-labelledby="timing-label" className="space-y-2">
                  <p id="timing-label" className="text-foreground text-sm font-medium">When it happened</p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {TIMING_MODES.map((mode) => (
                      <button key={mode.id} type="button" aria-pressed={timingMode === mode.id} onClick={() => setTimingMode(mode.id)} className={`${chip(timingMode === mode.id)} text-left`}>
                        <span className="block">{mode.label}</span><span className="block text-xs opacity-80">{mode.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </fieldset>
        </div>

        <aside className={`${PANEL} space-y-4 lg:sticky lg:top-6`}>
          <h2 className="text-foreground font-semibold">Ready to send</h2>
          <dl className="space-y-2 text-sm">
            {summary.map(({ label, value }) => (
              <div key={label}><dt className="text-muted text-xs">{label}</dt><dd className="text-foreground break-words">{value}</dd></div>
            ))}
          </dl>
          <button onClick={send} disabled={!isInitialized || running} className={`${PRIMARY} w-full`}>
            {running ? "Sending" : result && !result.skipped ? "Send again" : "Send data"}
          </button>
          {progress && (
            <div role="status" className="space-y-2">
              <div className="flex justify-between text-xs text-foreground"><span>{progress.label}</span><span>{progress.percent}%</span></div>
              <div className="h-2 bg-input-bg rounded-full overflow-hidden"><div className="h-full bg-product transition-all" style={{ width: `${progress.percent}%` }} /></div>
            </div>
          )}
          {error && <p role="alert" className="text-error text-sm">Couldn&apos;t send everything. {error}</p>}
        </aside>
      </div>

      {result && (
        <div ref={results} className="space-y-6 scroll-mt-6">
          <Results scenario={scenario} result={result} appHost={posthogAppUrl(config.apiHost)} personsUrl={simulatedPersonsUrl(config.apiHost)} />
        </div>
      )}
    </main>
  );
}

export default function TourPage() {
  const scenario = findScenario(useParams<{ id: string }>().id);
  if (scenario) return <TourForm key={scenario.id} scenario={scenario} />;
  return (
    <main className="max-w-3xl mx-auto p-6 text-foreground">There&apos;s no tour here. <Link href="/tours" className="text-product underline">See all tours</Link></main>
  );
}
