"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { usePosthog } from "@/contexts/PosthogContext";

/** Pages that can't do anything without a PostHog project. The parent layout checks the login. */
export default function ConnectedLayout({ children }: { children: ReactNode }) {
  const { config } = usePosthog();
  const router = useRouter();

  useEffect(() => {
    if (!config.apiKey) router.push("/");
  }, [config.apiKey, router]);

  return config.apiKey ? children : null;
}
