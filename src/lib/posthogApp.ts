/** The PostHog web app for a capture host. Unknown hosts, such as a reverse proxy, count as US Cloud. */
export function posthogAppUrl(apiHost: string): string {
  return apiHost.includes("eu.") ? "https://eu.posthog.com" : "https://us.posthog.com";
}
