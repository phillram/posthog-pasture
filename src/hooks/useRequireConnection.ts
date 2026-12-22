"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { usePosthog } from "@/contexts/PosthogContext";

/** Send people without a login or a project to the right page. True once both exist. */
export function useRequireConnection(): boolean {
  const { isAuthenticated, isLoading } = useAuth();
  const { config } = usePosthog();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) router.push("/login");
    else if (!config.apiKey) router.push("/");
  }, [isAuthenticated, isLoading, config.apiKey, router]);

  return !isLoading && isAuthenticated && Boolean(config.apiKey);
}
