"use client";

import { useState } from "react";
import Link from "next/link";
import { usePosthog } from "@/contexts/PosthogContext";

const BUTTON = "py-2 px-4 bg-product/10 hover:bg-product/20 text-product border border-product/30 rounded-lg text-sm transition-colors";

export default function RecordYourself() {
  const { isRecording, startSessionRecording, stopSessionRecording, getSessionReplayUrl } = usePosthog();
  const [message, setMessage] = useState("");

  const watch = () => {
    const url = getSessionReplayUrl();
    setMessage(url ? "" : "There's no recording yet. Start one first.");
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <section className="bg-card border border-product/30 rounded-xl p-6 space-y-4">
      <div>
        <h2 className="text-foreground font-semibold">Record yourself</h2>
        <p className="text-muted text-sm mt-1">
          {isRecording ? "This browser is being recorded." : "This browser isn't being recorded."} Use Pasture or the shop as you like, then watch it in PostHog. A new recording can take a few minutes to show up.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={isRecording ? stopSessionRecording : startSessionRecording} className={BUTTON}>{isRecording ? "Stop recording" : "Start recording"}</button>
        <Link href="/shop" className={BUTTON}>Open the shop</Link>
        <button onClick={watch} className={BUTTON}>Watch this session</button>
      </div>
      {message && <p role="status" className="text-warning text-sm">{message}</p>}
    </section>
  );
}
