import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { PosthogTarget } from "./posthogIngest";

// Constant-time compare, so the response time does not tell a caller how much
// of the secret they guessed right.
function matchesSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Check a cron request and read which project to send to.
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>`. We require it, so nobody
 * else can start a run.
 */
export function authorizeCron(request: Request, name: string): { target: PosthogTarget } | { denied: NextResponse } {
  const fail = (error: string, status: number) => {
    if (status === 500) console.error(`[cron/${name}] ${error}`);
    return { denied: NextResponse.json({ ok: false, error }, { status }) };
  };

  const apiKey = process.env.POSTHOG_API_KEY ?? process.env.POSTHOG_PROJECT_API_KEY;
  const apiHost = process.env.POSTHOG_HOST ?? process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";
  const secret = process.env.CRON_SECRET;
  if (!apiKey) return fail("POSTHOG_API_KEY (or POSTHOG_PROJECT_API_KEY) env var is not set", 500);
  if (!secret) return fail("CRON_SECRET env var is not set", 500);
  if (!matchesSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail("Unauthorized", 401);
  return { target: { apiKey, apiHost } };
}
