# Daily tours job (optional)

Runs every tour once a day, so your PostHog project stays full without anyone clicking. Session replay is separate, because a recording needs a real browser: see `.github/workflows/daily-replays.yml`.

Pasture works the same without this job. To leave it out, remove the `schedules` block from `vercel.json`.

## Setup on Vercel

1. Add three environment variables in your Vercel project, under **Settings → Environment Variables**:

   | Name | Value |
   | --- | --- |
   | `POSTHOG_API_KEY` (or `POSTHOG_PROJECT_API_KEY`) | Your PostHog project API key, the same one you use in Pasture |
   | `POSTHOG_HOST` (or `NEXT_PUBLIC_POSTHOG_HOST`) | `https://us.i.posthog.com` or `https://eu.i.posthog.com` |
   | `CRON_SECRET` | A random string. Vercel sends it with each scheduled request |

2. Redeploy. The job runs daily, starting between 15:00 and 15:15 UTC. To change the time, set the same hour in `vercel.json` and `DAILY_RUN_HOUR` in `src/lib/scenarios/dailyRun.ts`.

Vercel runs it only on the production site. The schedule also appears on preview deployments, where it starts switched off.

## Change what it sends

Each tour in `src/lib/scenarios/` has a `daily` field with the number of people and any options. Options left out use the tour's defaults. That number is for an ordinary day: weekends send fewer people and busy days more, unless the tour sets `steady: true`. It doesn't affect runs from the Tours page.

## Run it by hand

In Vercel, open **Observability → Schedules**, select `daily-tours`, and click **Run Schedule**. Or send the request yourself:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-pasture.vercel.app/api/cron/tours?only=journeys,errors"
```

Leave out `only` to run every tour. The response lists what each tour sent. If one fails, the others still run and the response names the one that failed.

## Run it again, or fill in a missed day

Each run covers the 24 hours that end at 15:00 UTC, however late it starts. Running it again before the next 15:00 sends the same events with the same IDs, so PostHog keeps one copy. Three things still add up:

- Support tickets, logs, traces and metrics, because PostHog can't merge those.
- A tour whose flags, surveys or early access features changed since the first run.
- A run from a different version of Pasture that sends other events.

To fill in a day the job missed, add `date`. It takes any of the past 30 days, and leaves out tickets and telemetry, because PostHog would date them today:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-pasture.vercel.app/api/cron/tours?date=2027-01-31"
```

## Other hosts

Any scheduler that can send that request works. It's a `GET` with the `Authorization` header.

## Turn it off

In Vercel, open **Observability → Schedules** and disable `daily-tours`. To remove it for good, delete the entry from `vercel.json` and redeploy.
