// Visits the deployed demo shop in headless Chrome, so PostHog gets new session
// replays every day. Each visitor in src/lib/replayScripts.ts comes once, and
// then a random few more.
// A recording needs a real page, so the server-side cron can't make one.
//
//   POSTHOG_API_KEY=phc_... node scripts/record-replays.ts [script-id ...]

import { chromium, type Browser, type Page } from "playwright";
import { pick, pickWeighted, randInt } from "../src/lib/random.ts";
import { REPLAY_SCRIPTS, newReplayVisitor, type ReplayScript, type ReplayStep } from "../src/lib/replayScripts.ts";

const siteUrl = (process.env.PASTURE_URL || "https://posthog-pasture.vercel.app").replace(/\/+$/, "");
const apiHost = process.env.POSTHOG_HOST || "https://us.i.posthog.com";
const apiKey = process.env.POSTHOG_API_KEY;
if (!apiKey) {
  console.error("POSTHOG_API_KEY is not set. Use the project API key, which starts with phc_.");
  process.exit(1);
}

const EXTRA_VISITS = randInt(4, 8);
const VISITS_AT_ONCE = 4;

// Every one is really Chrome, but PostHog reads the browser and system from this
// text. None may say "headless", or PostHog returns no flags, which would leave
// experiments and surveys out of these visits.
const CHROME = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0";
const DEVICES: readonly (readonly [{ width: number; height: number; mobile: boolean; userAgent: string }, number])[] = [
  [{ width: 1440, height: 900, mobile: false, userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36` }, 25],
  [{ width: 1920, height: 970, mobile: false, userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36` }, 20],
  [{ width: 1536, height: 740, mobile: false, userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/143.0.0.0` }, 8],
  [{ width: 1366, height: 680, mobile: false, userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0" }, 7],
  [{ width: 1280, height: 720, mobile: false, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15" }, 10],
  [{ width: 393, height: 660, mobile: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" }, 18],
  [{ width: 412, height: 760, mobile: true, userAgent: `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36` }, 14],
  [{ width: 820, height: 1060, mobile: true, userAgent: "Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" }, 5],
];

const PLACES = [
  { locale: "en-US", timezoneId: "America/Chicago" },
  { locale: "en-US", timezoneId: "America/Los_Angeles" },
  { locale: "en-GB", timezoneId: "Europe/London" },
  { locale: "de-DE", timezoneId: "Europe/Berlin" },
  { locale: "fr-FR", timezoneId: "Europe/Paris" },
  { locale: "ja-JP", timezoneId: "Asia/Tokyo" },
  { locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
  { locale: "en-AU", timezoneId: "Australia/Melbourne" },
];

const SOURCES: readonly (readonly [{ query?: string; referer?: string }, number])[] = [
  [{}, 25],
  [{ referer: "https://www.google.com/" }, 25],
  [{ referer: "https://www.reddit.com/" }, 8],
  [{ referer: "https://news.ycombinator.com/" }, 8],
  [{ referer: "https://chatgpt.com/" }, 8],
  [{ referer: "https://www.google.com/", query: "?utm_source=google&utm_medium=cpc&utm_campaign=winter_plushies" }, 10],
  [{ referer: "https://www.facebook.com/", query: "?utm_source=facebook&utm_medium=paid_social&utm_campaign=hoodie_launch" }, 8],
  [{ query: "?utm_source=newsletter&utm_medium=email&utm_campaign=weekly_quills" }, 8],
];

async function perform(page: Page, step: ReplayStep, typingDelay: number): Promise<void> {
  if (step.do === "pause") return page.waitForTimeout(step.ms);
  if (step.do === "scroll") {
    const current = await page.evaluate(() => window.scrollY);
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, (step.to - current) / 8);
      await page.waitForTimeout(60);
    }
    return;
  }
  const target = page.locator(`[data-attr="${step.on}"]`);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`${step.on} is not visible`);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y, { steps: 20 });

  if (step.do === "type") {
    await target.click();
    await target.pressSequentially(step.text, { delay: typingDelay });
  } else if (step.do === "rage") {
    for (let i = 0; i < 6; i++) await page.mouse.click(x, y, { delay: 20 });
  } else {
    await target.click();
  }
  await page.waitForTimeout(450);
}

type PosthogWindow = { posthog?: { __loaded?: boolean; register: (props: object) => void } };

/** Returns how many recording uploads PostHog accepted. */
async function visit(browser: Browser, script: ReplayScript): Promise<number> {
  const { width, height, mobile, userAgent } = pickWeighted(DEVICES);
  const { query = "", referer } = pickWeighted(SOURCES);
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, userAgent, ...pick(PLACES) });
  await context.addInitScript(
    (config) => localStorage.setItem("posthog_config", JSON.stringify(config)),
    { apiKey, apiHost }
  );
  const page = await context.newPage();
  let uploads = 0;
  page.on("response", (res) => {
    if (new URL(res.url()).pathname === "/s/" && res.ok()) uploads++;
  });

  try {
    await page.goto(`${siteUrl}/shop${query}`, { referer });
    // The page finishes loading before PostHog has started.
    await page.waitForFunction(() => (window as unknown as PosthogWindow).posthog?.__loaded);
    await page.evaluate(
      (id) => (window as unknown as PosthogWindow).posthog!.register({ pasture_replay_script: id, pasture_cron: true }),
      script.id
    );
    const typingDelay = randInt(30, 110);
    for (const step of script.steps(newReplayVisitor())) await perform(page, step, typingDelay);
    // Recordings upload in batches, so give the last one time to leave.
    await page.waitForTimeout(4000);
    await page.goto("about:blank");
    await page.waitForTimeout(500);
  } finally {
    await context.close();
  }
  return uploads;
}

const wanted = process.argv.slice(2);
const queue =
  wanted.length > 0
    ? REPLAY_SCRIPTS.filter((s) => wanted.includes(s.id))
    : [...REPLAY_SCRIPTS, ...Array.from({ length: EXTRA_VISITS }, () => pick(REPLAY_SCRIPTS))];
const browser = await chromium.launch();
let failures = 0;

async function visitUntilDone(): Promise<void> {
  for (let script = queue.shift(); script; script = queue.shift()) {
    try {
      const uploads = await visit(browser, script);
      if (uploads === 0) throw new Error("PostHog accepted no recording data. Check that session replay is on in the project.");
      console.log(`${script.id}: recorded (${uploads} uploads)`);
    } catch (err) {
      failures++;
      console.error(`${script.id}: ${(err as Error).message}`);
    }
  }
}

await Promise.all(Array.from({ length: VISITS_AT_ONCE }, visitUntilDone));
await browser.close();
process.exit(failures > 0 ? 1 : 0);
