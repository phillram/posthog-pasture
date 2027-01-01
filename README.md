# PostHog Pasture 🦔

An interactive sandbox for exploring and testing [PostHog](https://posthog.com). Connect your PostHog project, fire events, toggle feature flags, trigger surveys, generate experiment data, and inspect everything in real time.

Custom events fired from Pasture all start with `pasture_` (e.g. `pasture_purchase`, `pasture_user_logged_in`) so you can easily tell them apart from the rest of your project's events in PostHog.

## Tech Stack

| Layer     | Technology               |
| --------- | ------------------------ |
| Framework | Next.js 16 (App Router)  |
| UI        | React 19, Tailwind CSS 4 |
| Analytics | posthog-js               |
| Language  | TypeScript 6             |

---

## Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later, or 24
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
npm run test:browser  # Playwright, against the build, with a fake PostHog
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

Each PostHog product has its own colour, used on its menu link, cards, page and tour, so you can see at a glance which area you're in. A page and a tour about the same product share a colour, such as Errors and Error tracking. The Event Log uses the same colours, so each entry's badge matches the product it came from. The colours are set in `src/lib/productColors.ts`, and a test checks that every tour has one and that they stay easy to tell apart.

### Home

Where you land after logging in, at `/dashboard`. It shows which project you're connected to, and links to the tours and to every "Try it yourself" page.

### Console

Run posthog-js commands with ready-made examples and a reusable history, or run any JavaScript expression. A JavaScript run sends the code to PostHog. Sending the *result* is a separate toggle, off by default, because an expression can read cookies or localStorage.

### Identify

A Your PostHog Profile panel at the top shows your distinct ID, device ID, and session ID, whether you're identified or anonymous, your active groups, the person properties you've set, and any super properties stored locally. Long sections collapse so the panel stays compact. A Refresh button re-reads everything, and the panel also auto-refreshes whenever you submit one of the cards below.

Below the profile, manage who you are to PostHog: identify the current user with a distinct ID, reset back to anonymous, associate the user with a group (e.g. pasture or company), and set person properties on the fly. You can also remove named person properties again, reset the group associations, and set properties that PostHog uses **only** to evaluate feature flags — those never reach the person, so you can test flag targeting without changing your data. If your PostHog plan doesn't include group analytics, the Group Identify card surfaces the server's error inline.

### Events

Two sections:

- **Event Tracking** — send a ready-made event with one click, or send any custom event name with freeform JSON properties, and manage super properties (register, unregister, inspect). Session properties sit alongside them: they attach to every event the same way, but PostHog drops them when the session ends.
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

The flags that are on for you are also listed with their current values, and you can search them by name. PostHog doesn't send the browser flags that are off. You can activate / deactivate boolean flags, switch multivariate variants, reload from the server, or clear all local overrides. Each row also has a Peek button that opens the flag in PostHog in a new tab.

Any flag whose value you've changed locally is highlighted with a dashed warning-coloured outline so it's clear which values came from your project and which you've changed yourself. Hover over a highlighted pill to confirm it's an override. Clear Overrides wipes those markers along with the local values.

If the flag list stays empty after a few seconds, an ad blocker or privacy extension is most likely blocking the request — the Event Log will surface an error explaining what happened.

### Tours

Each tour fills one part of PostHog with realistic data. A tour's page lists what it sends and lets you choose how the data looks, how many people it covers and when it happened. The settings start with sensible values, so you can press **Send data** right away, or send every tour at once with those settings. **Send all** leaves out session replay, because a replay has to be recorded in an open browser.

| Tour | What it fills |
| --- | --- |
| Web analytics | Mostly anonymous visitors: pageviews with referrers, UTM tags, devices and countries, web vitals, autocapture, heatmaps, rage and dead clicks |
| User journeys | Funnels and paths from eight journeys, such as shopping, signing up and asking for help, with a call for each flag you choose |
| Returning users | Retention, stickiness and lifecycle, from the same people coming back each day, plus a purchase for each [warehouse order](#optional-data-warehouse) |
| People and identity | Anonymous visitors who sign up, visitors without a profile, aliases |
| Accounts and revenue | `company` groups, subscriptions, renewals, refunds and cancellations |
| Mobile app | App lifecycle events and screen views from iOS, Android and React Native |
| Experiments | Exposures and conversions for one flag or all of them, at the control rate and lift you choose, with results for each variant |
| Early access features | Enrollment updates for features at the concept, alpha or beta stage |
| Survey responses | Shown, sent, dismissed and abandoned events for each running survey |
| Support tickets | Real tickets in your support inbox, some with follow-up messages |
| Error tracking | Browser, Node and Python exceptions with stack traces, including bugs that arrive with a release and get fixed later |
| Logs, traces and metrics | OpenTelemetry data from three backend services |
| AI observability | Traces, generations, embeddings, feedback and evaluations |
| MCP analytics | Tool calls, missing capabilities and agent feedback |
| CSP violations | Content security policy reports |
| Session replay | Real recordings of six kinds of visitor using the demo shop, different every time |

Survey, early access, support and experiment data has to belong to something that exists in your project. If nothing is live, the tour says so and sends nothing.

**Experiments:** with **All experiments**, each person joins one experiment. Someone in several at once has one conversion to share between them, which hides the difference between variants. With one flag picked, everyone joins it. A control rate of 20% and a lift of 25% gives a test variant that converts at 25%.

**People who come back:** most tours take some of their people from the "Returning users" tour, so one person can visit, hit an error, chat with the assistant and open a ticket on the same day. They keep the same plan, company, country and usual device. This works for runs within the past day. A run over a longer window uses new people. In the daily job, half of the people in experiments joined in the past two weeks, and they stay in the same experiment. The rules are in `src/lib/scenarios/crowd.ts`.

**Releases and incidents:** the shop ships a release every Tuesday, which sends `pasture_release_deployed` and brings one new bug that is fixed within three weeks. About one day in 14 has an incident lasting two or three hours: payments fail, the database slows down, or the AI provider goes down. It shows in every tour it would affect, such as errors, logs, page speed, AI chats and tickets. Both depend only on the date. They're in `src/lib/scenarios/story.ts`.

**Timing:** visits follow each person's own daytime, with quieter weekends and an occasional busy day. The daily job sends fewer people on quiet days and more on busy ones, and grows slowly from January 2027 until it levels off. The curves are in `src/lib/traffic.ts`.

Every simulated person has a `pasture_tour: true` property. People from the experiments and journeys tours also have `pasture_experiment` or `pasture_journey`. After a run, **People from tours** opens that list in PostHog, where you can delete them.

Each tour lives in `src/lib/scenarios/`. The page and the daily cron both run the same code, so adding a tour there adds it to both.

### Shop

A small demo shop at `/shop`, linked from the session replay tour. That page can also start and stop a recording of you, and open it in PostHog. Session replay needs a real page, so this is where the recordings happen. The gift card button is broken and the size guide does nothing, both on purpose. A message sent from its Help page opens a support ticket if your project has support turned on.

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
- **Danger Zone** — a full reset that disconnects and clears everything. To become a new anonymous person instead, press Reset on the Identify page

> Capture Settings apply the moment you flip them. Changing the API key or host reloads the page, because posthog-js cannot repoint a loaded SDK at a different project.

---

## Navigation

- **Tours:** send data as a crowd of made-up people. Your own session isn't touched. The Tours page lists every tour.
- **Try it yourself:** Events, Identify, Flags, Errors, Surveys and Console. These send data as you, through the PostHog SDK.

Home, Event log and Config sit beside them.

---

## Data & Privacy

All configuration and session data is kept locally in your browser. Nothing is persisted on any server; your API key is only ever sent to PostHog.

---

## Optional: daily data

Two scheduled jobs can keep your project filled without anyone clicking. They are optional, and Pasture works the same without them.

| Job | Runs on | When (UTC) | Sends |
| --- | --- | --- | --- |
| `/api/cron/tours` | Vercel | 15:00 | Every tour except session replay |
| `daily-replays.yml` | GitHub Actions | 15:30 | 10 to 14 session replays from the deployed shop, each with its own steps, device, language and traffic source |

**Vercel job:** set `POSTHOG_API_KEY`, `POSTHOG_HOST` and `CRON_SECRET` in your Vercel project, then redeploy. The [job's README](./src/app/api/cron/tours/README.md) has the details, including how to change what it sends.

**Replay job:** add a repository secret named `POSTHOG_API_KEY` with your project API key. If you deployed your own copy, also add repository variables `PASTURE_URL` and, outside US Cloud, `POSTHOG_HOST`. GitHub pauses scheduled workflows in a public repository after 60 days without activity. Turn it back on from the Actions tab.

To record replays by hand:

```bash
npx playwright install chromium
POSTHOG_API_KEY=phc_... npm run replays
```

---

## Optional: data warehouse

Pasture also serves made-up business data that PostHog's data warehouse can import. It needs no key, and every row is invented.

| Table | Rows | Joins to |
| --- | --- | --- |
| `/api/warehouse/customers` | People from the "Returning users" tour | Persons, on `distinct_id` |
| `/api/warehouse/orders` | The last 90 days of shop orders | `customers`, `products` |
| `/api/warehouse/refunds` | About 6% of those orders | `orders` |
| `/api/warehouse/products` | The demo shop's catalog, with cost and stock | |
| `/api/warehouse/invoices` | A year of monthly invoices for the twelve companies | Company groups, on `company_key` |

The daily "Returning users" job sends a `pasture_purchase` event for each order placed the day before, with the same `order_id`, person, amount and time. Purchases from other tours, and ones you make in the shop yourself, have no `order_id` and aren't in the warehouse. Every purchase is of a product from the shop's catalog, at its price.

Each response is `{ "data": [...], "next": "<url or null>" }`, oldest change first. Pass `updated_since` with an ISO date to get only newer rows.

In PostHog, add a **Custom REST source** and paste this manifest. With the prefix `pasture`, the tables are named like `custom.pasture.orders`. If you deployed your own copy, change `base_url`.

```json
{
  "client": { "base_url": "https://posthog-pasture.vercel.app/api/warehouse" },
  "resource_defaults": {
    "endpoint": { "data_selector": "data", "paginator": { "type": "json_response", "next_url_path": "next" } }
  },
  "resources": [
    { "name": "customers", "primary_key": "id", "endpoint": { "path": "/customers", "incremental": { "cursor_path": "updated_at", "start_param": "updated_since" } } },
    { "name": "orders", "primary_key": "id", "endpoint": { "path": "/orders", "incremental": { "cursor_path": "updated_at", "start_param": "updated_since" } } },
    { "name": "refunds", "primary_key": "id", "endpoint": { "path": "/refunds", "incremental": { "cursor_path": "updated_at", "start_param": "updated_since" } } },
    { "name": "products", "primary_key": "id", "endpoint": { "path": "/products", "incremental": { "cursor_path": "updated_at", "start_param": "updated_since" } } },
    { "name": "invoices", "primary_key": "id", "endpoint": { "path": "/invoices", "incremental": { "cursor_path": "updated_at", "start_param": "updated_since" } } }
  ]
}
```
