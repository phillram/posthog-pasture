"use client";

import Link from "next/link";
import HedgehogGif from "@/components/HedgehogGif";
import NotConnectedNotice from "@/components/NotConnectedNotice";
import { useAuth } from "@/contexts/AuthContext";
import { usePosthog } from "@/contexts/PosthogContext";
import { posthogAppUrl } from "@/lib/posthogApp";
import { SCENARIOS } from "@/lib/scenarios";
import { TRY_PAGES } from "@/lib/tryPages";

export default function HomePage() {
  const { user } = useAuth();
  const { config, isInitialized, isOptedOut, flagsFailed } = usePosthog();

  return (
    <main className="max-w-5xl mx-auto p-6 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Welcome, {user?.name || "Guest"}</h1>
          {isInitialized && (
            <p className="text-muted text-sm mt-1">
              Connected to <span className="font-mono">{config.apiKey.slice(0, 10)}…</span> at {config.apiHost.replace(/^https?:\/\//, "")}.{" "}
              <a href={posthogAppUrl(config.apiHost)} target="_blank" rel="noopener noreferrer" className="text-cyan underline">Open PostHog</a>
              {" · "}
              <Link href="/config" className="text-cyan underline">Change project</Link>
            </p>
          )}
        </div>
        <HedgehogGif index={0} size="sm" />
      </div>

      <NotConnectedNotice />

      {isOptedOut && (
        <div className="bg-warning/10 border border-warning/30 rounded-lg p-4 text-warning text-sm">
          You&apos;ve opted out, so this browser sends nothing to PostHog as you. Tours still send data.{" "}
          <Link href="/config" className="underline font-medium">Opt back in</Link>
        </div>
      )}

      {flagsFailed && (
        <div className="bg-error/10 border border-error/30 rounded-lg p-4 text-error text-sm">
          PostHog didn&apos;t answer the flag request, so flag values aren&apos;t available. An ad blocker or a privacy extension is the usual cause.
        </div>
      )}

      <section className="bg-card border border-cyan/30 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-foreground">Fill your project with data</h2>
          <p className="text-muted text-sm mt-1">
            {/* The session replay tour has its own page, so it isn't in SCENARIOS. */}
            {SCENARIOS.length + 1} tours send data as a crowd of made-up people, from web analytics to AI. Run one, or send them all.
          </p>
        </div>
        <Link href="/tours" className="py-2.5 px-5 bg-cyan hover:bg-cyan-hover text-black font-semibold rounded-lg text-sm transition-colors">
          See the tours
        </Link>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-foreground">Try it yourself</h2>
        <p className="text-muted text-sm mt-1 mb-4">These send data as you, through the PostHog SDK.</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {TRY_PAGES.map((page) => (
            <Link key={page.href} href={page.href} className="bg-card hover:bg-card-hover border border-border rounded-xl p-5 transition-colors block">
              <h3 className="text-foreground font-semibold">{page.emoji} {page.label}</h3>
              <p className="text-muted text-sm mt-1">{page.description}</p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
