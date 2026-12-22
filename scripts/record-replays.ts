// Visits the deployed demo shop in headless Chrome, once per visitor in
// src/lib/replayScripts.ts, so PostHog gets new session replays every day.
// A recording needs a real page, so the server-side cron can't make one.
//
//   POSTHOG_API_KEY=phc_... node scripts/record-replays.ts [script-id ...]

import { chromium, type Browser, type Page } from "playwright";
import { REPLAY_SCRIPTS, fillText, newReplayVisitor, type ReplayScript, type ReplayStep } from "../src/lib/replayScripts.ts";

const siteUrl = (process.env.PASTURE_URL || "https://posthog-pasture.vercel.app").replace(/\/+$/, "");
const apiHost = process.env.POSTHOG_HOST || "https://us.i.posthog.com";
const apiKey = process.env.POSTHOG_API_KEY;
if (!apiKey) {
  console.error("POSTHOG_API_KEY is not set. Use the project API key, which starts with phc_.");
  process.exit(1);
}

// PostHog returns no flags to a browser that calls itself headless, which would
// leave experiments and surveys out of these visits.
const USER_AGENTS = {
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  mobile: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
};

async function perform(page: Page, step: ReplayStep, visitor: { name: string; email: string }): Promise<void> {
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
    await target.pressSequentially(fillText(step.text, visitor), { delay: 55 });
  } else if (step.do === "rage") {
    for (let i = 0; i < 6; i++) await page.mouse.click(x, y, { delay: 20 });
  } else {
    await target.click();
  }
  await page.waitForTimeout(450);
}

/** Returns how many recording uploads PostHog accepted. */
async function visit(browser: Browser, script: ReplayScript): Promise<number> {
  const { width, height, mobile } = script.viewport;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, userAgent: mobile ? USER_AGENTS.mobile : USER_AGENTS.desktop });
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
    await page.goto(`${siteUrl}/shop`);
    await page.evaluate(
      (id) => (window as unknown as { posthog?: { register: (p: object) => void } }).posthog?.register({ pasture_replay_script: id, pasture_cron: true }),
      script.id
    );
    const visitor = newReplayVisitor();
    for (const step of script.steps) await perform(page, step, visitor);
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
const scripts = wanted.length > 0 ? REPLAY_SCRIPTS.filter((s) => wanted.includes(s.id)) : REPLAY_SCRIPTS;
const browser = await chromium.launch();
let failures = 0;
await Promise.all(
  scripts.map(async (script) => {
    try {
      const uploads = await visit(browser, script);
      if (uploads === 0) throw new Error("PostHog accepted no recording data. Check that session replay is on in the project.");
      console.log(`${script.id}: recorded (${uploads} uploads)`);
    } catch (err) {
      failures++;
      console.error(`${script.id}: ${(err as Error).message}`);
    }
  })
);
await browser.close();
process.exit(failures > 0 ? 1 : 0);
