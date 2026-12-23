/** Pages that send data as you, through the PostHog SDK. The menu and Home both list them from here. */
export const TRY_PAGES = [
  { href: "/events", emoji: "📖", label: "Events", description: "Send ready-made or custom events, and look up every kind of event." },
  { href: "/identify", emoji: "👤", label: "Identify", description: "Choose who you are to PostHog, and set person and group properties." },
  { href: "/flags", emoji: "🚩", label: "Flags", description: "See your feature flags and override them in this browser." },
  { href: "/errors", emoji: "🐞", label: "Errors", description: "Send one exception, or a batch of different ones." },
  { href: "/surveys", emoji: "📝", label: "Surveys", description: "Show and answer the surveys in your project." },
  { href: "/console", emoji: "⌨️", label: "Console", description: "Run posthog-js commands and JavaScript in the page." },
];
