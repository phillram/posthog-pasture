import { chance, pick, randInt, randomUuid } from "../random";
import { Session, deviceFor, webProps } from "./session";
import { recentIncident, type IncidentKind } from "./story";
import type { CaptureEvent, Scenario, SupportTicket } from "./types";

const PRODUCTS = ["hedgehog mug", "beanie", "tote", "sticker pack", "hoodie"];
const PAGES = ["Search", "Checkout", "The size guide", "My order history"];

/** Each topic is an opening message and what the same person may add later. */
const TOPICS: { topic: string; messages: () => [string, ...string[]] }[] = [
  {
    topic: "delivery",
    messages: () => {
      const order = randInt(10_000, 99_999);
      return [
        `Hi, order #${order} was due ${pick(["yesterday", "on Monday", "last week"])} and it still isn't here. Can you check where it is?`,
        "The tracking page hasn't changed for three days.",
        "It just turned up, sorry! You can close this.",
      ];
    },
  },
  {
    topic: "wrong_item",
    messages: () => {
      const [ordered, received] = [pick(PRODUCTS.slice(0, 2)), pick(PRODUCTS.slice(2))];
      return [`I ordered a ${ordered} but got a ${received}. How do I swap it?`, "I still have the packaging, if that helps."];
    },
  },
  {
    topic: "gift_card",
    messages: () => ["My gift card doesn't work. I press Apply and nothing happens.", `I tried ${pick(["Chrome", "Safari", "my phone"])} too. Same thing.`],
  },
  {
    topic: "refund",
    messages: () => [`I returned a ${pick(PRODUCTS)} ${randInt(5, 14)} days ago. When will I get my money back?`, "It was paid by card, not with a gift card."],
  },
  {
    topic: "bug",
    messages: () => [`${pick(PAGES)} is stuck on loading. I've refreshed a few times.`, "It works in a private window, so it might be something saved in my browser."],
  },
  {
    topic: "billing",
    messages: () => ["I was charged twice this month. Can you refund one of the payments?", "Both payments show the same date on my bank statement."],
  },
  {
    topic: "feature_request",
    messages: () => [`Could you add ${pick(["a wish list", "gift wrapping", "Apple Pay", "a dark theme"])}? I'd use it every time I order.`],
  },
  {
    topic: "praise",
    messages: () => [`The ${pick(PRODUCTS)} is even better than I hoped. Thank you!`],
  },
];

/** What people write about on the day of an incident. */
const INCIDENT_TOPICS: Record<IncidentKind, (typeof TOPICS)[number]> = {
  payments: { topic: "payment_failed", messages: () => [`I ${pick(["can't pay", "tried to pay three times"])}. It says the payment provider isn't answering.`, "Was I charged? My bank shows a pending payment."] },
  database: { topic: "site_down", messages: () => [`The shop ${pick(["won't load", "is really slow today", "shows an error on every page"])}. Is it just me?`, "It's working again now, thanks."] },
  ai_provider: { topic: "assistant_down", messages: () => ["The chat assistant keeps saying it can't answer. Can a person help me instead?", "I only wanted to know when my order arrives."] },
};

export const support: Scenario = {
  id: "support",
  label: "Support tickets",
  emoji: "🎫",
  description: "Shop customers ask for help, and some write again before anyone answers.",
  sends: [
    "Real tickets in your support inbox, about deliveries, refunds, bugs and more",
    "The visit to the help page that led to each ticket",
  ],
  destinations: [{ label: "Support tickets", path: "/support/tickets" }],
  options: [
    { id: "followUpPct", type: "number", label: "People who write again", help: "They add to their own ticket.", min: 0, max: 100, unit: "%", presets: [0, 40, 100], default: 40 },
  ],
  defaultUsers: 5,
  // PostHog can notify a team about each new ticket, so a run stays small.
  maxUsers: 25,
  daily: { users: 4, steady: true },
  returning: { from: "regulars", pct: 80 },
  liveOnly: true,
  timingNote: "PostHog dates a ticket when it arrives, so these all happen now.",
  needsRemote: "supportToken",
  build(ctx) {
    const token = ctx.remote.supportToken;
    if (!token) return { events: [], skipped: "Support is off in this project. Turn it on in PostHog, then run this again." };

    const events: CaptureEvent[] = [];
    const incident = recentIncident(ctx.now, ctx.timingMode);
    const tickets = ctx.users.map((user, index): SupportTicket => {
      const { topic, messages } = incident && chance(70) ? INCIDENT_TOPICS[incident.kind] : pick(TOPICS);
      const [first, ...later] = messages();
      const visit = new Session({ ...ctx, timingMode: "burst" }, user, {
        index,
        common: { ...deviceFor(user), ...webProps(ctx.siteUrl, "/shop/help", "Help") },
      })
        .add("$pageview")
        .add("pasture_form_submitted", { form_name: "shop_help", topic })
        .build();
      events.push(...visit);
      return {
        distinctId: user.distinctId,
        widgetSessionId: randomUuid(),
        sessionId: String(visit[0].properties.$session_id),
        name: String(user.personProps.name ?? user.distinctId),
        email: String(user.personProps.email),
        url: `${ctx.siteUrl}/shop/help`,
        messages: chance(Number(ctx.options.followUpPct)) ? [first, ...later] : [first],
      };
    });
    return { events, support: { token, tickets } };
  },
};
