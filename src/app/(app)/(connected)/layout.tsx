"use client";

import type { ReactNode } from "react";
import NotConnectedNotice from "@/components/NotConnectedNotice";
import { usePosthog } from "@/contexts/PosthogContext";

/** Pages that can't do anything without a PostHog project. The parent layout checks the login. */
export default function ConnectedLayout({ children }: { children: ReactNode }) {
  const { config } = usePosthog();
  if (config.apiKey) return children;
  return (
    <main className="max-w-5xl mx-auto p-6">
      <NotConnectedNotice effect="This page needs a project to work with." />
    </main>
  );
}
