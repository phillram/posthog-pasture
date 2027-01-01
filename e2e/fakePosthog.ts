import { gunzipSync } from "node:zlib";
import { test as base, expect, type Page, type Request } from "playwright/test";

export { expect };

export const PROJECT_A = `phc_${"A".repeat(32)}`;
export const PROJECT_B = `phc_${"B".repeat(32)}`;

interface SentEvent {
  event: string;
  properties: Record<string, unknown> & { token: string };
}

/** Everything the page sends to PostHog. Nothing reaches the internet. */
interface FakePosthog {
  sent: SentEvent[];
  /** How `/flags` requests end: answered, refused the way an ad blocker does, or never. */
  flags: "answered" | "blocked" | "silent";
  /** The projects that received `event`, in order. */
  projectsFor: (event: string) => string[];
}

const FLAGS = { "hog-dance": "sonic", "new-checkout": true };

function eventsIn(request: Request): SentEvent[] {
  const body = request.postDataBuffer();
  if (!body) return [];
  const text = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body).toString() : body.toString();
  const encoded = /^data=([^&]+)/.exec(text);
  try {
    const parsed = JSON.parse(encoded ? Buffer.from(decodeURIComponent(encoded[1]), "base64").toString() : text);
    const list: unknown[] = Array.isArray(parsed) ? parsed : (parsed.batch ?? [parsed]);
    return list.filter((e): e is SentEvent => typeof e === "object" && e !== null && "event" in e && "properties" in e);
  } catch {
    return [];
  }
}

export const test = base.extend<{ posthog: FakePosthog; pageErrors: string[] }>({
  posthog: [
    async ({ context }, provide) => {
      const fake: FakePosthog = {
        sent: [],
        flags: "answered",
        projectsFor: (event) => fake.sent.filter((e) => e.event === event).map((e) => e.properties.token),
      };
      await context.route((url) => url.hostname !== "localhost", (route) => {
        const request = route.request();
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/flags") && fake.flags === "blocked") return route.abort("blockedbyclient");
        if (pathname.startsWith("/flags") && fake.flags === "silent") return;
        fake.sent.push(...eventsIn(request));
        const script = request.resourceType() === "script";
        const flags = Object.fromEntries(
          Object.entries(FLAGS).map(([key, value]) => [key, { key, enabled: true, variant: typeof value === "string" ? value : undefined, metadata: {} }])
        );
        return route.fulfill({
          contentType: script ? "text/javascript" : "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: script ? "" : JSON.stringify({ status: 1, flags, featureFlags: FLAGS, surveys: [], supportedCompression: ["gzip-js"] }),
        });
      });
      await provide(fake);
    },
    { auto: true },
  ],
  pageErrors: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
    await provide(errors);
  },
});

/** Connect to a project from the start page, then log in as a guest. */
export async function connect(page: Page, project: string): Promise<void> {
  await page.goto("/");
  await submitKey(page, project);
  await page.getByRole("button", { name: "Continue as Guest" }).click();
  await page.waitForURL("**/dashboard");
}

export async function submitKey(page: Page, project: string): Promise<void> {
  const key = page.getByPlaceholder(/^phc_/);
  // The form ignores what is typed before React has loaded, so try until it's accepted.
  await expect(async () => {
    if (new URL(page.url()).pathname === "/login") return;
    await key.fill("", { timeout: 1_000 });
    await key.fill(project, { timeout: 1_000 });
    await page.getByRole("button", { name: "Connect & Continue" }).click({ timeout: 1_000 });
    await page.waitForURL("**/login", { timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
}

/** Send a custom event from the Events page. */
export async function capture(page: Page, event: string): Promise<void> {
  await page.goto("/events");
  await page.getByPlaceholder("event_name").fill(event);
  await page.getByRole("button", { name: "Capture Event" }).click();
}
