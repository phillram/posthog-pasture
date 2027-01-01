import { PROJECT_A, PROJECT_B, capture, connect, expect, submitKey, test } from "./fakePosthog";

const PAGES = [
  "/dashboard", "/tours", "/tours/journeys", "/tours/replays", "/events", "/identify", "/flags", "/errors",
  "/surveys", "/console", "/event-log", "/config", "/shop", "/shop/checkout",
];

test("every page opens without an error", async ({ page, pageErrors }) => {
  await connect(page, PROJECT_A);
  for (const path of PAGES) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.getByRole("heading").first(), path).toBeVisible();
  }
  expect(pageErrors).toEqual([]);
});

test("an event reaches the connected project, and stays in the event log after a reload", async ({ page, posthog }) => {
  await connect(page, PROJECT_A);
  await capture(page, "pasture_browser_test");
  await expect.poll(() => posthog.projectsFor("pasture_browser_test")).toEqual([PROJECT_A]);

  await page.goto("/event-log");
  await expect(page.getByRole("button", { name: /pasture_browser_test/ })).toBeVisible();
});

test("a full reset stops events, and the next connection goes to the new project", async ({ page, posthog }) => {
  await connect(page, PROJECT_A);
  await capture(page, "pasture_before_reset");
  await expect.poll(() => posthog.projectsFor("pasture_before_reset")).toEqual([PROJECT_A]);

  await page.goto("/config");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reset Everything" }).click();
  await expect(page.getByRole("button", { name: "Connect & Continue" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => [localStorage.getItem("posthog_config"), sessionStorage.getItem("posthog_pasture_event_log")])).toEqual([null, null]);

  posthog.sent.length = 0;
  await submitKey(page, PROJECT_B);
  await capture(page, "pasture_after_reset");
  await expect.poll(() => posthog.projectsFor("pasture_after_reset")).toEqual([PROJECT_B]);
  expect(new Set(posthog.sent.map((e) => e.properties.token))).toEqual(new Set([PROJECT_B]));
});

test("changing the key in Configuration moves events to the new project", async ({ page, posthog }) => {
  await connect(page, PROJECT_A);
  await page.goto("/config");
  await page.getByPlaceholder(/^phc_/).fill(PROJECT_B);
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Save & reconnect" }).click()]);

  await capture(page, "pasture_after_switch");
  await expect.poll(() => posthog.projectsFor("pasture_after_switch")).toEqual([PROJECT_B]);
});

test("a flag override survives a reload until it's cleared", async ({ page }) => {
  await connect(page, PROJECT_A);
  await page.goto("/flags");
  const choice = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(choice("Sonic")).toHaveAttribute("aria-pressed", "true");

  await choice("CGI").click();
  await expect(choice("CGI")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(choice("CGI")).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Clear Overrides" }).click();
  await expect(choice("Sonic")).toHaveAttribute("aria-pressed", "true");
});

for (const flags of ["blocked", "silent"] as const) {
  test(`the Flags page says so when the flag request is ${flags}`, async ({ page, posthog }) => {
    // Blocked from the start, so there are no saved values to fall back on.
    posthog.flags = "blocked";
    await connect(page, PROJECT_A);
    posthog.flags = flags;
    await page.goto("/flags");
    // posthog-js waits a few seconds before it gives up on a silent request.
    await expect(page.getByText("PostHog never answered the flag request.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Waiting for flags to load")).toBeHidden();
  });
}

test("person properties are sent, and stay on the Identify page after a reload", async ({ page, posthog }) => {
  await connect(page, PROJECT_A);
  await page.goto("/identify");
  await page.locator("textarea").first().fill('{"favorite_hedgehog": "Max"}');
  await page.getByRole("button", { name: "Set Person Properties" }).click();
  await expect.poll(() => posthog.sent.some((e) => JSON.stringify(e).includes('"favorite_hedgehog":"Max"'))).toBe(true);

  await page.reload();
  await expect(page.locator("pre", { hasText: '"favorite_hedgehog": "Max"' })).toBeVisible();
});

test("opting out stops events, also after a reload", async ({ page, posthog }) => {
  await connect(page, PROJECT_A);
  await page.goto("/config");
  await page.getByRole("button", { name: "Opt Out" }).click();
  await expect(page.getByText("Opted out.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Opted out.")).toBeVisible();

  posthog.sent.length = 0;
  await capture(page, "pasture_opted_out");
  await page.goto("/config");
  await page.getByRole("button", { name: "Opt In" }).click();
  await capture(page, "pasture_opted_in");
  await expect.poll(() => posthog.projectsFor("pasture_opted_in")).toEqual([PROJECT_A]);
  expect(posthog.projectsFor("pasture_opted_out")).toEqual([]);
});
