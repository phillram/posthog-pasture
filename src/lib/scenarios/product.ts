import { chance, hashUnit, pick, randInt } from "../random";
import { randomPurchaseProps } from "../purchase";
import { flagAttributionProps } from "../simulatedUsers";
import { Session, randomDevice, webProps } from "./session";
import type { CaptureEvent, RemoteSurvey, Scenario, SimUser } from "./types";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const COHORT_WEEKS = 8;

// ── Retention ────────────────────────────────────────────────────────────────

/** Odds that a regular shows up on a given day, by weeks since they joined. */
export function returnOdds(weeksSinceJoining: number): number {
  return 12 + 48 * Math.pow(0.7, weeksSinceJoining);
}

/**
 * The same person on every run: `userNumber` in the group that joined in the
 * week `weekStartMs` falls in. Retention needs IDs that come back.
 */
function regularUser(weekIndex: number, userNumber: number): SimUser {
  const distinctId = `pasture_regular_w${weekIndex}_${String(userNumber).padStart(3, "0")}`;
  const plan = hashUnit(`plan:${distinctId}`);
  return {
    distinctId,
    flags: {},
    personProps: {
      name: distinctId,
      email: `${distinctId}@pasture.test`,
      plan: plan < 0.6 ? "free" : plan < 0.9 ? "pro" : "enterprise",
      signup_date: new Date(weekIndex * WEEK_MS).toISOString(),
      pasture_simulated: true,
      pasture_regular: true,
    },
  };
}

export const retention: Scenario = {
  id: "retention",
  label: "Returning users",
  emoji: "🔁",
  description: "The same people come back day after day, and each weekly group slowly fades.",
  sends: [
    "Repeat visits from stable users, so retention, stickiness and lifecycle charts fill in",
    "Feature use, searches and purchases on each visit",
  ],
  destinations: [
    { label: "New retention insight", path: "/insights/new?insight=RETENTION" },
    { label: "Cohorts", path: "/cohorts" },
  ],
  options: [
    { id: "days", type: "number", label: "Days of history", help: "How many past days to fill. Running this twice adds the visits twice.", min: 1, max: 30, unit: "days", presets: [1, 7, 14, 30], default: 14 },
  ],
  defaultUsers: 80,
  maxUsers: 400,
  daily: { users: 160, options: { days: 1 } },
  timingNote: "Visits are spread over the days of history you picked.",
  build(ctx) {
    const events: CaptureEvent[] = [];
    const days = Number(ctx.options.days);
    const perWeek = Math.max(1, Math.round(ctx.users.length / COHORT_WEEKS));
    let index = 0;

    for (let daysAgo = days - 1; daysAgo >= 0; daysAgo--) {
      const dayEnd = ctx.now - daysAgo * DAY_MS;
      const currentWeek = Math.floor(dayEnd / WEEK_MS);
      for (let weeksAgo = 0; weeksAgo < COHORT_WEEKS; weeksAgo++) {
        for (let n = 1; n <= perWeek; n++) {
          if (!chance(returnOdds(weeksAgo))) continue;
          const user = regularUser(currentWeek - weeksAgo, n);
          const session = new Session({ ...ctx, timingMode: "1d" }, user, {
            index: index++,
            now: dayEnd,
            common: { ...randomDevice(), ...webProps(ctx.siteUrl, "/dashboard", "Dashboard") },
          });
          session.add("pasture_user_logged_in", { method: "email" });
          session.add("$pageview");
          for (let i = 0; i < randInt(1, 4); i++) {
            session.add("pasture_feature_used", { feature: pick(["charts", "reports", "exports", "dashboards", "alerts"]) });
          }
          if (chance(12)) session.add("pasture_purchase", randomPurchaseProps());
          events.push(...session.build());
        }
      }
    }
    return { events };
  },
};

// ── Accounts and revenue ─────────────────────────────────────────────────────

const COMPANIES = [
  "Bramble & Co", "Quill Logistics", "Burrow Bank", "Thicket Travel", "Acorn Health", "Mossy Media",
  "Hollow Tree Homes", "Fernway Foods", "Dewdrop Design", "Nightfall Games", "Hedgerow HR", "Root & Stem",
].map((name, i) => ({
  key: `pasture_company_${String(i + 1).padStart(2, "0")}`,
  name,
  industry: ["retail", "logistics", "finance", "travel", "healthcare", "media"][i % 6],
  plan: (["starter", "growth", "enterprise"] as const)[i % 3],
  employees: [12, 45, 180, 600][i % 4],
}));

const PLAN_PRICE = { starter: 49, growth: 299, enterprise: 1499 } as const;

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
      const company = COMPANIES[index % COMPANIES.length];
      const currency = ctx.options.currency === "mixed" ? pick(["USD", "EUR", "GBP"]) : String(ctx.options.currency);
      const amount = PLAN_PRICE[company.plan];
      const session = new Session(ctx, user, {
        index,
        common: { $groups: { company: company.key }, ...randomDevice() },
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

// ── Experiments ──────────────────────────────────────────────────────────────

/**
 * How much a variant changes conversion, as a multiplier. It comes from the
 * flag and variant names, so a variant that wins today also wins tomorrow.
 */
export function variantMultiplier(flagKey: string, variant: string): number {
  if (variant === "control") return 1;
  return 0.6 + hashUnit(`${flagKey}:${variant}`);
}

export const experiments: Scenario = {
  id: "experiments",
  label: "All experiments",
  emoji: "🧪",
  description: "Users are split across the project's experiments, and some variants convert better than others.",
  sends: [
    "One experiment per person, with the variant PostHog assigned",
    "Product views, carts, checkouts, purchases and sign-ups credited to that variant",
    "The same strength for each variant on every run, so results build up over days",
  ],
  destinations: [
    { label: "Experiments", path: "/experiments" },
    { label: "Feature flags", path: "/feature_flags" },
  ],
  options: [
    { id: "baselinePct", type: "number", label: "Control conversion", help: "Purchase rate for people who see the control variant.", min: 1, max: 80, unit: "%", presets: [10, 20, 40], default: 20 },
  ],
  defaultUsers: 200,
  maxUsers: 500,
  daily: { users: 400 },
  needsFlags: true,
  build(ctx) {
    const events = ctx.users.flatMap((user, index) => {
      const variants = Object.entries(user.flags)
        .filter((entry): entry is [string, string] => typeof entry[1] === "string")
        .sort(([a], [b]) => a.localeCompare(b));
      if (variants.length === 0) return [];
      // One experiment each. Someone in every experiment at once has a single
      // conversion to share between them, so no variant's effect shows up.
      const [key, variant] = variants[index % variants.length];
      const session = new Session(ctx, user, {
        index,
        common: { ...randomDevice(), ...flagAttributionProps({ [key]: variant }) },
      });
      session.add("$feature_flag_called", { $feature_flag: key, $feature_flag_response: variant });

      const purchasePct = Math.min(95, Number(ctx.options.baselinePct) * variantMultiplier(key, variant));
      // One draw for the whole funnel, so nobody buys without a cart.
      const draw = Math.random() * 100;
      session.add("pasture_product_viewed", { category: "plushies" });
      if (draw < purchasePct * 2.2) session.add("pasture_add_to_cart", { qty: 1 });
      if (draw < purchasePct * 1.5) session.add("pasture_checkout_started", { cart_value: randomPurchaseProps().price });
      if (draw < purchasePct) session.add("pasture_purchase", randomPurchaseProps());
      if (chance(purchasePct * 0.8)) session.add("pasture_signup", { source: "experiment" });
      return session.build();
    });
    return events.length > 0
      ? { events }
      : { events, skipped: "No multivariate flags came back for these users. Create an experiment in PostHog, or check that /flags isn't blocked." };
  },
};

// ── Surveys ──────────────────────────────────────────────────────────────────

const GOOD_ANSWERS = ["The hedgehogs make it.", "Fast and easy to use.", "Checkout took me ten seconds.", "Nothing to add, I like it."];
const BAD_ANSWERS = ["The gift card box never works.", "Shipping cost was a surprise.", "Search didn't find the mug.", "Pages feel slow on my phone."];

function answer(question: RemoteSurvey["questions"][number], happy: boolean): unknown {
  switch (question.type) {
    case "rating": {
      const scale = question.scale ?? 5;
      const lowest = scale === 10 ? 0 : 1;
      const middle = Math.ceil((scale + lowest) / 2);
      return happy ? randInt(Math.min(middle + 1, scale), scale) : randInt(lowest, middle);
    }
    case "single_choice":
      return pick(question.choices ?? ["Other"]);
    case "multiple_choice": {
      const choices = question.choices ?? ["Other"];
      const chosen = choices.filter(() => chance(45));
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
  daily: { users: 25 },
  needsRemote: "surveys",
  build(ctx) {
    const running = ctx.remote.surveys.filter(isRunning);
    if (running.length === 0) return { events: [], skipped: "No survey is running. Launch one in PostHog, then run this again." };

    const events = ctx.users.flatMap((user, index) => {
      const survey = running[index % running.length];
      const base = {
        $survey_id: survey.id,
        $survey_name: survey.name,
        $survey_submission_id: crypto.randomUUID(),
        ...(survey.current_iteration
          ? { $survey_iteration: survey.current_iteration, $survey_iteration_start_date: survey.current_iteration_start_date }
          : {}),
      };
      const session = new Session(ctx, user, { index, common: { ...randomDevice(), ...webProps(ctx.siteUrl, "/shop", "Hedgehog shop") } });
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

// ── Product tours ────────────────────────────────────────────────────────────

export const productTours: Scenario = {
  id: "product-tours",
  label: "Product tours",
  emoji: "🎈",
  description: "New users step through your live product tours. Some finish and some leave partway.",
  sends: ["Tour shown, step shown, step completed, dismissed and completed events"],
  destinations: [{ label: "Product tours", path: "/product_tours" }],
  options: [
    { id: "dropPct", type: "number", label: "Drop-off per step", help: "People who close the tour at each step.", min: 0, max: 90, unit: "%", presets: [5, 15, 40], default: 15 },
  ],
  defaultUsers: 40,
  maxUsers: 300,
  daily: { users: 25 },
  needsRemote: "tours",
  build(ctx) {
    const live = ctx.remote.tours.filter((tour) => isRunning(tour) && tour.steps.length > 0);
    if (live.length === 0) return { events: [], skipped: "No product tour is live. Launch one in PostHog, then run this again." };

    const events = ctx.users.flatMap((user, index) => {
      const tour = live[index % live.length];
      const base = { $product_tour_id: tour.id, $product_tour_name: tour.name, $product_tour_type: tour.tour_type ?? "tour" };
      const session = new Session(ctx, user, { index, common: { ...randomDevice(), ...webProps(ctx.siteUrl, "/shop", "Hedgehog shop") } });
      session.add("product tour shown", { ...base, $product_tour_render_reason: "auto", $product_tour_steps_count: tour.steps.length });
      for (const [order, step] of tour.steps.entries()) {
        const stepProps = { ...base, $product_tour_step_id: step.id, $product_tour_step_order: order, $product_tour_step_type: step.type };
        session.add("product tour step shown", stepProps);
        if (chance(Number(ctx.options.dropPct))) {
          session.add("product tour dismissed", { ...stepProps, $product_tour_dismiss_reason: "user_clicked_skip" });
          return session.build();
        }
        session.add("product tour step completed", stepProps);
      }
      session.add("product tour completed", { ...base, $product_tour_steps_count: tour.steps.length });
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
  needsRemote: "earlyAccessFeatures",
  build(ctx) {
    const features = ctx.remote.earlyAccessFeatures.filter((f) => f.flagKey);
    if (features.length === 0) {
      return { events: [], skipped: "No early access feature is open. Move one to concept, alpha or beta in PostHog, then run this again." };
    }
    const events = ctx.users.flatMap((user, index) => {
      const feature = features[index % features.length];
      const enrolled = chance(Number(ctx.options.joinPct));
      return new Session(ctx, user, { index, common: randomDevice() })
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
