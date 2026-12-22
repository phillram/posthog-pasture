"use client";

import Link from "next/link";
import { usePosthog } from "@/contexts/PosthogContext";

export default function NotConnectedNotice({ effect = "Events will not be sent." }: { effect?: string }) {
  const { isInitialized } = usePosthog();
  if (isInitialized) return null;
  return (
    <div className="bg-warning/10 border border-warning/30 rounded-lg p-4 text-warning text-sm">
      PostHog is not connected. {effect}{" "}
      <Link href="/" className="underline font-medium">Set up your API key</Link>
    </div>
  );
}
