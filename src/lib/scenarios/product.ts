import { chance, hashHex, hashUnit, pick, pickWeighted, randInt, randomUuid, uuidv7 } from "../random";
import { ordersPlacedOn } from "../warehouse";
import { COHORT_WEEKS, COMPANIES, DAY_MS, PLAN_PRICE, companyOf, regularsOn } from "./people";
import { Session, deviceFor, webProps } from "./session";
import type { CaptureEvent, RemoteSurvey, Scenario } from "./types";

// ── Retention ────────────────────────────────────────────────────────────────

export const retention: Scenario = {
  id: "retention",
  label: "Returning users",
  emoji: "🔁",
  description: "The same people come back day after day, and each weekly group slowly fades.",
  sends: [
    "Repeat visits from stable users, so retention, stickiness and lifecycle charts fill in",
    "Logins and feature use on each visit",
    "A shop visit and purchase for each data warehouse order, with the same order ID, person and amount",
  ],
  destinations: [
    { label: "New retention insight", path: "/insights/new?insight=RETENTION" },
    { label: "Cohorts", path: "/cohorts" },
  ],
  options: [
    { id: "days", type: "number", label: "Days of history", help: "How many past days to fill. Running this twice adds the visits twice, but not the purchases.", min: 1, max: 30, unit: "days", presets: [1, 7, 14, 30], default: 14 },
  ],
  defaultUsers: 80,
  maxUsers: 400,
  daily: { users: 400, options: { days: 1 }, steady: true },
  timingNote: "Visits are spread over the days of history you picked.",
  build(ctx) {
    const events: CaptureEvent[] = [];
    const days = Number(ctx.options.days);
    const perWeek = Math.max(1, Math.round(ctx.users.length / COHORT_WEEKS));
    let index = 0;

    for (let daysAgo = days - 1; daysAgo >= 0; daysAgo--) {
      const dayEnd = ctx.now - daysAgo * DAY_MS;
      for (const user of regularsOn(dayEnd, perWeek)) {
        const session = new Session({ ...ctx, timingMode: "1d" }, user, {
          index: index++,
          now: dayEnd,
          common: { ...deviceFor(user), ...webProps(ctx.siteUrl, "/dashboard", "Dashboard") },
        });
        session.add("pasture_user_logged_in", { method: "email" });
        session.add("$pageview");
        for (let i = 0; i < randInt(1, 4); i++) {
          session.add("pasture_feature_used", { feature: pick(["charts", "reports", "exports", "dashboards", "alerts"]) });
        }
        events.push(...session.build());
      }
    }

    // Whole UTC days that have ended. The daily job starts at a slightly
    // different time each day, so "the last 24 hours" would miss some orders.
    const today = Math.floor(ctx.now / DAY_MS);
    for (let day = today - days; day < today; day++) {
      for (const { row, customer, product, placedAt } of ordersPlacedOn(day, ctx.now)) {
        const page = (path: string, title: string) => webProps(ctx.siteUrl, path, title);
        const item = { sku: product.id, price: product.price };
        const productPage = page(`/shop/product/${product.id}`, product.name);
        const checkout = page("/shop/checkout", "Checkout");
        const session = new Session({ ...ctx, timingMode: "1h" }, customer, { index: index++, endAt: placedAt, common: deviceFor(customer) });
        session.add("$pageview", productPage);
        session.add("pasture_product_viewed", { ...productPage, ...item });
        session.add("pasture_add_to_cart", { ...productPage, ...item, qty: row.quantity });
        session.add("$pageview", checkout);
        session.add("pasture_checkout_started", { ...checkout, cart_value: row.amount });
        session.add(
          "pasture_purchase",
          { ...checkout, order_id: row.id, item: product.id, items: row.quantity, price: row.amount, currency: row.currency, $revenue: row.amount },
          // PostHog merges events with the same ID, so running this twice doesn't double the revenue.
          uuidv7(placedAt, hashHex(row.id, 10))
        );
        events.push(...session.build());
      }
    }
    return { events };
  },
};

// ── Accounts and revenue ─────────────────────────────────────────────────────

export const accounts: Scenario = {
  id: "accounts",
  label: "Accounts and revenue",
  emoji: "🏢",
  description: "People at twelve companies use the product, and their companies subscribe, upgrade and cancel.",
  sends: [
    "Company groups with industry, plan and size",
    "Events tied to a company, for group insights",
    "Subscriptions, renewals, refunds and cancellations with amounts and currencies",
  ],
  destinations: [
    { label: "Revenue analytics", path: "/revenue_analytics" },
    { label: "People and groups", path: "/persons" },
  ],
  options: [
    { id: "churnPct", type: "number", label: "Cancellation rate", help: "Subscriptions that end in this run.", min: 0, max: 100, unit: "%", presets: [0, 8, 25], default: 8 },
    { id: "currency", type: "select", label: "Currency", help: "PostHog converts amounts to your project's currency.", choices: [{ value: "mixed", label: "Mixed" }, { value: "USD", label: "USD" }, { value: "EUR", label: "EUR" }, { value: "GBP", label: "GBP" }], default: "mixed" },
  ],
  defaultUsers: 36,
  maxUsers: 300,
  daily: { users: 36 },
  returning: { from: "regulars", pct: 80 },
  build(ctx) {
    const events: CaptureEvent[] = COMPANIES.map((company) => ({
      event: "$groupidentify",
      distinct_id: `$company_${company.key}`,
      timestamp: new Date(ctx.now).toISOString(),
      properties: {
        ...ctx.tags,
        $group_type: "company",
        $group_key: company.key,
        $group_set: { name: company.name, industry: company.industry, plan: company.plan, employees: company.employees, pasture_simulated: true },
      },
    }));

    ctx.users.forEach((user, index) => {
      const company = user.returning ? companyOf(user.distinctId) : COMPANIES[index % COMPANIES.length];
      const currency = ctx.options.currency === "mixed" ? pick(["USD", "EUR", "GBP"]) : String(ctx.options.currency);
      const amount = PLAN_PRICE[company.plan];
      const session = new Session(ctx, user, {
        index,
        common: { $groups: { company: company.key }, ...deviceFor(user) },
      });
      session.add("pasture_user_logged_in", { method: "sso" });
      session.add("pasture_feature_used", { feature: pick(["team_invites", "billing", "audit_log"]) });

      const billing = { plan: company.plan, currency, subscription_id: `sub_${company.key}` };
      if (chance(Number(ctx.options.churnPct))) {
        session.add("pasture_subscription_cancelled", { ...billing, reason: pick(["too_expensive", "missing_feature", "switched"]) });
      } else if (chance(35)) {
        session.add("pasture_subscription_started", { ...billing, $revenue: amount, amount });
      } else if (chance(50)) {
        session.add("pasture_subscription_renewed", { ...billing, $revenue: amount, amount });
      } else if (chance(20)) {
        session.add("pasture_refund_issued", { ...billing, $revenue: -amount, amount: -amount });
      }
      events.push(...session.build());
    });
    return { events };
  },
};

// ── Surveys ──────────────────────────────────────────────────────────────────

const GOOD_ANSWERS = [
  "The hedgehogs make it.", "Fast and easy to use.", "Checkout took me ten seconds.", "Nothing to add, I like it.",
  "Delivery was a day early.", "The mug survived my dishwasher.", "Support answered in minutes.", "Please make more colors of the hoodie.", "Easy to find what I wanted.", "My kid sleeps with the plushie now.",
];
const BAD_ANSWERS = [
  "The gift card box never works.", "Shipping cost was a surprise.", "Search didn't find the mug.", "Pages feel slow on my phone.",
  "The size guide doesn't open.", "My order came without the stickers.", "I had to log in twice.", "Too many emails after one purchase.", "I couldn't tell if my payment went through.", "The beanie was smaller than it looked.",
];

/** From 1 to 5, the same every day, so a choice that wins keeps winning. */
function popularity(choice: string): number {
  return 1 + hashUnit(`choice:${choice}`) * 4;
}

function answer(question: RemoteSurvey["questions"][number], happy: boolean): unknown {
  switch (question.type) {
    case "rating": {
      const scale = question.scale ?? 5;
      const lowest = scale === 10 ? 0 : 1;
      const middle = Math.ceil((scale + lowest) / 2);
      return happy ? randInt(Math.min(middle + 1, scale), scale) : randInt(lowest, middle);
    }
    case "single_choice":
      return pickWeighted((question.choices ?? ["Other"]).map((choice) => [choice, popularity(choice)] as const));
    case "multiple_choice": {
      const choices = question.choices ?? ["Other"];
      const chosen = choices.filter((choice) => chance(15 + 12 * popularity(choice)));
      return chosen.length > 0 ? chosen : [pick(choices)];
    }
    case "link":
      return "link clicked";
    default:
      return pick(happy ? GOOD_ANSWERS : BAD_ANSWERS);
  }
}

export function isRunning(item: { start_date?: string | null; end_date?: string | null }): boolean {
  return Boolean(item.start_date) && !item.end_date;
}

export const surveys: Scenario = {
  id: "surveys",
  label: "Survey responses",
  emoji: "📝",
  description: "People see your running surveys. Some answer, some close them, some give up halfway.",
  sends: ["Shown, sent, dismissed and abandoned events for each running survey", "Answers that match each question's type and scale"],
  destinations: [{ label: "Surveys", path: "/surveys" }],
  options: [
    { id: "responsePct", type: "number", label: "Response rate", help: "People who finish the survey.", min: 0, max: 100, unit: "%", presets: [15, 40, 80], default: 40 },
    { id: "happyPct", type: "number", label: "Happy answers", help: "Sets the ratings and the tone of open answers.", min: 0, max: 100, unit: "%", presets: [30, 70, 95], default: 70 },
  ],
  defaultUsers: 40,
  maxUsers: 300,
  daily: { users: 60 },
  returning: { from: "regulars", pct: 60 },
  needsRemote: "surveys",
  build(ctx) {
    const running = ctx.remote.surveys.filter(isRunning);
    if (running.length === 0) return { events: [], skipped: "No survey is running. Launch one in PostHog, then run this again." };

    const events = ctx.users.flatMap((user, index) => {
      const survey = running[index % running.length];
      const base = {
        $survey_id: survey.id,
        $survey_name: survey.name,
        $survey_submission_id: randomUuid(),
        ...(survey.current_iteration
          ? { $survey_iteration: survey.current_iteration, $survey_iteration_start_date: survey.current_iteration_start_date }
          : {}),
      };
      const session = new Session(ctx, user, { index, common: { ...deviceFor(user), ...webProps(ctx.siteUrl, "/shop", "Hedgehog shop") } });
      session.add("survey shown", base);

      const happy = chance(Number(ctx.options.happyPct));
      const responses = survey.questions.map((question) => ({ id: question.id, question: question.question, response: answer(question, happy) }));
      const keyed = Object.fromEntries(
        responses.map((r, i) => [r.id ? `$survey_response_${r.id}` : i === 0 ? "$survey_response" : `$survey_response_${i}`, r.response])
      );
      if (chance(Number(ctx.options.responsePct))) {
        session.add("survey sent", { ...base, ...keyed, $survey_questions: responses, $survey_completed: true });
      } else if (chance(75)) {
        session.add("survey dismissed", { ...base, $survey_partially_completed: false });
      } else {
        session.add("survey abandoned", base);
      }
      return session.build();
    });
    return { events };
  },
};

// ── Early access ─────────────────────────────────────────────────────────────

export const earlyAccess: Scenario = {
  id: "early-access",
  label: "Early access features",
  emoji: "🌱",
  description: "People join and leave the features you've opened for early access.",
  sends: ["Enrollment updates for each early access feature, plus the matching person property"],
  destinations: [{ label: "Early access features", path: "/early_access_features" }],
  options: [
    { id: "joinPct", type: "number", label: "People who join", help: "The rest opt out.", min: 0, max: 100, unit: "%", presets: [30, 70, 100], default: 70 },
  ],
  defaultUsers: 20,
  maxUsers: 200,
  daily: { users: 10 },
  returning: { from: "regulars", pct: 80 },
  needsRemote: "earlyAccessFeatures",
  build(ctx) {
    const features = ctx.remote.earlyAccessFeatures.filter((f) => f.flagKey);
    if (features.length === 0) {
      return { events: [], skipped: "No early access feature is open. Move one to concept, alpha or beta in PostHog, then run this again." };
    }
    const events = ctx.users.flatMap((user, index) => {
      const feature = features[index % features.length];
      // The same person gives the same answer every day.
      const enrolled = hashUnit(`join:${feature.flagKey}:${user.distinctId}`) * 100 < Number(ctx.options.joinPct);
      return new Session(ctx, user, { index, common: deviceFor(user) })
        .add("$feature_enrollment_update", {
          $feature_flag: feature.flagKey,
          $feature_enrollment: enrolled,
          $feature_enrollment_stage: feature.stage,
          $early_access_feature_name: feature.name,
          $set: { [`$feature_enrollment/${feature.flagKey}`]: enrolled },
        })
        .build();
    });
    return { events };
  },
};
