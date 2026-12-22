"use client";

import Link from "next/link";
import Navbar from "@/components/Navbar";
import { useRequireConnection } from "@/hooks/useRequireConnection";
import { REPLAY_SCRIPTS } from "@/lib/replayScripts";

export default function ReplayToursPage() {
  if (!useRequireConnection()) return null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-4xl mx-auto p-6 space-y-6">
        <div>
          <Link href="/tours" className="text-cyan text-sm">← All tours</Link>
          <h1 className="text-2xl font-bold text-foreground mt-2">Session replay</h1>
          <p className="text-muted text-sm max-w-xl">
            Pick a visitor and watch them use the demo shop. PostHog records it as a real session, with clicks, console logs, network requests and errors.
            Each visit takes under a minute and starts as a new person, so PostHog stops linking this browser to who you were before.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          {REPLAY_SCRIPTS.map((script) => (
            <div key={script.id} className="bg-card border border-cyan/30 rounded-xl p-5 flex flex-col gap-3">
              <div>
                <h2 className="text-foreground font-semibold">{script.emoji} {script.label}</h2>
                <p className="text-muted text-sm mt-1">{script.description}</p>
              </div>
              {/* A full page load, so the visit starts a fresh recording. */}
              <a href={`/shop?autoplay=${script.id}`} className="mt-auto self-start py-2 px-4 bg-cyan hover:bg-cyan-hover text-black font-semibold rounded-lg text-sm transition-colors">
                Play this visit
              </a>
            </div>
          ))}
        </div>
        <p className="text-muted text-sm">
          Want to make your own recording? <Link href="/shop" className="text-cyan underline">Open the shop</Link> and click around.
        </p>
      </main>
    </div>
  );
}
