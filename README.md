# PostHog Pasture 🦔

An interactive sandbox for exploring and testing [PostHog](https://posthog.com). Connect your PostHog project, fire events, toggle feature flags, trigger surveys, generate experiment data, and inspect everything in real time.

Custom events fired from Pasture all start with `pasture_` (e.g. `pasture_purchase`, `pasture_user_logged_in`) so you can easily tell them apart from the rest of your project's events in PostHog.

## Tech Stack

| Layer     | Technology               |
| --------- | ------------------------ |
| Framework | Next.js 16 (App Router)  |
| UI        | React 19, Tailwind CSS 4 |
| Analytics | posthog-js               |
| Language  | TypeScript 5             |

---

## Prerequisites

- [Node.js](https://nodejs.org/) v20 or later
- A PostHog account with a Project API Key — find it in PostHog → Settings → Project Details

---

## Getting Started

```bash
# Install dependencies
npm install

# Start the development server (http://localhost:3000)
npm run dev

# Build and start for production
npm run build
npm start
```

### Checks

```bash
npm run lint       # ESLint, with the Next.js config
npm run typecheck  # tsc --noEmit
npm test           # Vitest, over the pure modules in src/lib
```

---

## Setup & Login

On first load you land on the Setup page. Paste your Project API Key, choose your API host (US Cloud, EU Cloud, or your own self-hosted instance or reverse proxy), and click Connect & Continue.

Then log in with any username + password `test`, continue as a guest, or register a new account. Registration and login both have an "Apply feature flags" toggle — turn it on if you want flag evaluations to be logged at login.

> API Key locations:
>
> - US: https://us.posthog.com/settings/project-details
> - EU: https://eu.posthog.com/settings/project-details

---

## Pages

Each page is themed in its own colour so you can see at a glance which area you're in: Identify purple, Events orange, Errors red, Flags green, Experiments yellow, Journeys brown, Tours cyan, Surveys pink, Sandboxes cyan. The Event Log uses the same palette so each entry's badge matches the area it came from.

### Dashboard

The main workspace. Two sections:

- **Quick Events** — one-click buttons that fire common event types (purchase, signup, error, pageview, session recording start/stop, etc.). Hover any button for a tooltip showing what it sends. Once a recording is running, "Watch This Session" opens it in PostHog's replay player.
- **Sandboxes** — run arbitrary JavaScript in an expression sandbox, or run any PostHog SDK command from an in-page console with quick-command buttons and a reusable history. The JS sandbox sends the code you ran to PostHog. Sending the *result* is a separate toggle, off by default, because an expression can read cookies or localStorage.

### Identify

A Your PostHog Profile panel at the top shows your distinct ID, device ID, and session ID, whether you're identified or anonymous, your active groups, the person properties you've set, and any super properties stored locally. Long sections collapse so the panel stays compact. A Refresh button re-reads everything, and the panel also auto-refreshes whenever you submit one of the cards below.

Below the profile, manage who you are to PostHog: identify the current user with a distinct ID, reset back to anonymous, associate the user with a group (e.g. pasture or company), and set person properties on the fly. You can also remove named person properties again, reset the group associations, and set properties that PostHog uses **only** to evaluate feature flags — those never reach the person, so you can test flag targeting without changing your data. If your PostHog plan doesn't include group analytics, the Group Identify card surfaces the server's error inline.

### Events

Two sections:

- **Event Tracking** — send any custom event name with freeform JSON properties, and manage super properties (register, unregister, inspect). Session properties sit alongside them: they attach to every event the same way, but PostHog drops them when the session ends.
- **Event Reference** — a browsable catalogue of every PostHog event type, grouped into collapsible categories. Each entry has a description, a code example, and a Fire Event button to send a live demo. Demo events are named `pasture_demo_*` so they never mix with your real event names, and the Groups entry calls `posthog.group()` rather than sending an event.

### Errors

Build and capture custom exceptions. Pick a message, error type, source file, and line number — or flip "Throw real JS error" on to send a genuine stack trace. A Quick Trigger Error button sends a one-click test exception. The Quick Fire Errors panel lets you fire a chosen preset (or a random mix) multiple times in one go using a count selector.

### Flags

Explore the feature flags from your PostHog project. Any flag carrying a JSON payload shows it under the flag's row.

Three demo flags drive live hedgehog GIF animations — set them up in PostHog to see it in action:

| Flag         | Type         | Values                   | Effect                                          |
| ------------ | ------------ | ------------------------ | ----------------------------------------------- |
| `hog-spin`   | Boolean      | `true` / `false`         | Shows a spinning hedgehog when enabled          |
| `hog-dance`  | Multivariate | `sonic`, `cgi`, `triple` | Each variant shows a different dancing hedgehog |
| `hog-action` | Multivariate | `run`, `sleep`, `swim`   | Hedgehog running, sleeping, or swimming         |

All project flags are also listed with their current values. You can activate / deactivate boolean flags, switch multivariate variants, reload from the server, or clear all local overrides. Each row also has a Peek button that opens the flag in PostHog in a new tab.

Any flag whose value you've changed locally is highlighted with a dashed warning-coloured outline so it's clear which values came from your project and which you've changed yourself. Hover over a highlighted pill to confirm it's an override. Clear Overrides wipes those markers along with the local values.

If the flag list stays empty after a few seconds, an ad blocker or privacy extension is most likely blocking the request — the Event Log will surface an error explaining what happened.

### Experiments

A wizard that generates realistic experiment data in your PostHog project using simulated users. Each simulated user gets their own distinct ID so your own session is never affected.

Walk through five steps: pick a feature flag, choose how many simulated users to generate, set the conversion rates, pick a conversion action, and choose an event-timing spread (Burst through Past 30 days) so trend lines look natural rather than spiking at the moment of the run.

Conversion takes two numbers: a baseline for the control variant, and a lift for the test variants. Control at 20% with a +25% lift gives a test variant that converts at 25%, so PostHog has a real difference to measure. Set the lift to 0% for a deliberate null result, or below 0% for a test variant that loses.

Every simulated person is identified with a full profile (name, email, country, signup date, plan tier) and tagged with a `pasture_experiment: true` person property so you can filter for users created by this page in PostHog. The plan tier is randomised per user so a run produces a realistic mix of personas.

The results view shows totals, conversion rate, a per-variant breakdown that marks the control and each variant's lift against it, and a table of every simulated user with their assigned variant and conversion status. Two links go to PostHog: the experiments dashboard, and the person list filtered to the users this page created, which is how you clean them up afterwards.

### Journeys

Simulate end-to-end user journeys in your PostHog project. Pick how many simulated users you want, choose one or more of eight pre-built flows (Shopper, Window Shopper, New Signup, Search & Browse, Checkout Abandon, Feature Explorer, Support Ticket, Power User), and pick a person profile preset (Casual, Power User, Enterprise).

Each simulated user gets a randomly-generated identity, has feature flags fetched for them, and runs the full flow — login, profile properties, page views, the journey-specific actions, and logout — so you'll see realistic funnels and paths in PostHog. With multiple flows selected, users are split across them. Your own session is never touched.

Every simulated person is identified with the same full profile shape used by Experiments (name, email, country, signup date, plan tier) and tagged with a `pasture_journey: true` person property so you can filter for users created by this page in PostHog.

An **Event timing** picker controls how event timestamps are spread. Burst keeps every event close to "now" with tiny gaps (good for a quick test). Past hour, Past day, Past 5 / 10 / 15 / 30 days each start the session somewhere inside that window and spread the events across an uneven set of gaps, so trend lines and funnels show natural curves instead of one tall spike. Every timestamp lands at or before now, whatever the flow length or flag count, because PostHog rejects timestamps far in the future.

The results view shows total users, total events sent, a flow breakdown, a per-event tally, and a per-user table. A "View these persons in PostHog →" link opens the person list filtered to `pasture_journey`, which is also how you remove the data a run created.

Every event from one simulated user shares a `$session_id`, so PostHog reads the journey as one session.

### Tours

Guided wizards that each fill one part of PostHog with realistic data. Pick a tour to choose how the data looks, how many people it covers and when it happened, or send all of them with the default settings.

| Tour | What it fills |
| --- | --- |
| Web analytics | Pageviews with referrers, UTM tags, devices and countries, web vitals, autocapture, heatmaps, rage and dead clicks |
| Returning users | Retention, stickiness and lifecycle, from the same people coming back each day |
| People and identity | Anonymous visitors who sign up, visitors without a profile, aliases |
| Accounts and revenue | `company` groups, subscriptions, renewals, refunds and cancellations |
| Mobile app | App lifecycle events and screen views from iOS, Android and React Native |
| All experiments | Exposures and conversions for every multivariate flag. Each person joins one experiment, so variant differences build up over days |
| Early access features | Enrollment updates for features at the concept, alpha or beta stage |
| Survey responses | Shown, sent, dismissed and abandoned events for each running survey |
| Product tours | Step-by-step progress through each live product tour |
| Error tracking | Browser, Node and Python exceptions with stack traces |
| Logs, traces and metrics | OpenTelemetry data from three backend services |
| AI observability | Traces, generations, embeddings, feedback and evaluations |
| MCP analytics | Tool calls, missing capabilities and agent feedback |
| CSP violations | Content security policy reports |
| Session replay | Real recordings of six visitors using the demo shop |

Survey, product tour, early access and experiment data has to belong to something that exists in your project. If nothing is live, the tour says so and sends nothing.

Each tour lives in `src/lib/scenarios/`. The page and the daily cron both run the same code, so adding a tour there adds it to both.

### Shop

A small demo shop at `/shop`. Session replay needs a real page, so this is where the recordings happen. The gift card button is broken and the size guide does nothing, both on purpose.

### Surveys

Auto-loads the surveys from your PostHog project on arrival. By default only Running surveys are shown, grouped by status and sorted alphabetically inside each group. Flip "Show all statuses" to also see drafts, scheduled, and completed surveys. A status breakdown across the top shows how many of each you have. Reload Surveys refetches from PostHog.

Each survey card shows its name with a coloured status badge (Draft / Running / Complete) and:

- **Trigger** — for popover surveys, render the survey as it would appear in a real in-product popover
- For API-type surveys, a full inline form (open text, ratings, single/multi choice, links) with a Submit button
- An expandable **Targeting conditions** panel showing the URL, selector, events, and linked flag that control when the survey matches

Submitting the inline form sends a `survey shown` event and then a `survey sent` event, both with the same `$survey_submission_id`, and keys each answer the way PostHog reads it. The answers show up in the survey's results in PostHog.

### Event Log

A live feed of events captured during your session — identifications, person and group properties, exceptions, feature flags, and any custom events you fire from the app. Each entry shows a colour-coded type badge, timestamp, event name, and a property count. Rows start collapsed; click a row to expand its full properties and click again to collapse. The log is capped at the most recent 100 entries and persists across page navigation and refreshes within the same browser tab. Some automatically captured events are kept out of the log to reduce noise — they're still sent to PostHog as normal.

Filter by type, search by name or properties, export with Copy JSON or Download JSON, or empty the log with Clear Log.

### Config

- **Connection** — view status, change API key, switch between US Cloud, EU Cloud, and a custom host, save & reconnect
- **Capture Settings** — toggle autocapture, pageview capture, pageleave capture, exception autocapture, session recording
- **Privacy & Consent** — opt in / opt out of event capturing, and read PostHog's own consent record (granted / denied / pending)
- **Danger Zone** — reset person data (new anonymous ID) or a full reset that disconnects and clears everything

> Capture Settings apply the moment you flip them. Changing the API key or host reloads the page, because posthog-js cannot repoint a loaded SDK at a different project.

---

## Navigation

Setup → Login / Register → Dashboard → Identify → Events → Errors → Flags → Experiments → Tours → Journeys → Surveys → Event Log → Config

---

## Data & Privacy

All configuration and session data is kept locally in your browser. Nothing is persisted on any server; your API key is only ever sent to PostHog.

---

## Optional: daily data

Three scheduled jobs can keep your project filled without anyone clicking. They are optional, and Pasture works the same without them.

| Job | Runs on | When (UTC) | Sends |
| --- | --- | --- | --- |
| `/api/cron/journeys` | Vercel | 14:00 | 50 users across eight journeys |
| `/api/cron/tours` | Vercel | 15:00 | Every tour except session replay |
| `daily-replays.yml` | GitHub Actions | 15:30 | Six session replays from the deployed shop |

**Vercel jobs:** set `POSTHOG_API_KEY`, `POSTHOG_HOST` and `CRON_SECRET` in your Vercel project, then redeploy. The [journeys README](./src/app/api/cron/journeys/README.md) has the details. Sizes for the tours job are in each scenario's `daily` field.

**Replay job:** add a repository secret named `POSTHOG_API_KEY` with your project API key. If you deployed your own copy, also add repository variables `PASTURE_URL` and, outside US Cloud, `POSTHOG_HOST`. GitHub pauses scheduled workflows in a public repository after 60 days without activity. Turn it back on from the Actions tab.

To record replays by hand:

```bash
npx playwright install chromium
POSTHOG_API_KEY=phc_... npm run replays
```
