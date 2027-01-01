import { buildVariantRates, pickControlVariant } from "../experimentRates";
import type { FlagValue } from "../posthogIngest";
import { productProps, purchaseProps } from "../purchase";
import { chance, hashUnit, pick, random } from "../random";
import { SHOP_PRODUCTS, type ShopProduct } from "../shopCatalog";
import { flagAttributionProps } from "../simulatedUsers";
import { Session, deviceFor } from "./session";
import type { Scenario } from "./types";

const GOALS: { event: string; label: string; props: (product: ShopProduct) => Record<string, unknown> }[] = [
  { event: "pasture_purchase", label: "Purchase", props: (product) => purchaseProps(product) },
  { event: "pasture_signup", label: "Sign-up", props: () => ({ source: "experiment" }) },
  { event: "pasture_checkout_started", label: "Checkout started", props: ({ price }) => ({ cart_value: price }) },
  { event: "pasture_feature_used", label: "Feature used", props: () => ({ feature: "experiment_feature" }) },
  { event: "pasture_form_submitted", label: "Form submitted", props: () => ({ form_name: "experiment_form" }) },
];

const ALL_FLAGS = "*all";
const EVERY_GOAL = "*every";

/**
 * How much of the lift a variant gets when every experiment runs at once, from
 * -0.5 to 1.5. It comes from the flag and variant names, so a variant that
 * wins today also wins tomorrow.
 */
export function liftShare(flagKey: string, variant: string): number {
  return hashUnit(`${flagKey}:${variant}`) * 2 - 0.5;
}

function assignedFlag(flags: Record<string, FlagValue>, choice: string, index: number): [string, FlagValue] | null {
  // Someone the flag is off for still belongs in the run, as "false".
  if (choice !== ALL_FLAGS) return [choice, flags[choice] ?? false];
  const variants = Object.entries(flags)
    .filter(([, value]) => typeof value === "string")
    .sort(([a], [b]) => a.localeCompare(b));
  // One experiment each. Someone in every experiment at once has a single
  // conversion to share between them, so no variant's effect shows up.
  return variants.length > 0 ? variants[index % variants.length] : null;
}

export const experiments: Scenario = {
  id: "experiments",
  label: "Experiments",
  emoji: "🧪",
  description: "People join one experiment each, and some variants convert better than others.",
  sends: [
    "A flag exposure with the variant PostHog assigned",
    "Conversions credited to that variant, at the rates you choose",
    "The same strength for each variant on every run, so results build up over days",
  ],
  destinations: [
    { label: "Experiments", path: "/experiments" },
    { label: "Feature flags", path: "/feature_flags" },
  ],
  options: [
    { id: "flag", type: "flag", label: "Experiment", help: "Pick one flag to put everyone in it, or split people across all your flags with variants.", choices: [{ value: ALL_FLAGS, label: "All experiments" }], default: ALL_FLAGS },
    { id: "goal", type: "select", label: "Goal", help: "What people do when they convert.", choices: [{ value: EVERY_GOAL, label: "Every goal, with a shopping funnel" }, ...GOALS.map((g) => ({ value: g.event, label: g.label }))], default: EVERY_GOAL },
    { id: "baselinePct", type: "number", label: "Control conversion", help: "How many people convert with the control variant.", min: 1, max: 100, unit: "%", presets: [5, 10, 20, 50], default: 20 },
    { id: "liftPct", type: "number", label: "Lift", help: "How much better the top test variant does than control. Use 0 for no difference, or a negative number to make it lose. With all experiments, each variant gets its own share, and some lose.", min: -100, max: 500, unit: "%", presets: [-25, 0, 25, 50, 100], default: 50 },
  ],
  defaultUsers: 200,
  maxUsers: 500,
  daily: { users: 400 },
  returning: { from: "visitors", pct: 50 },
  needsFlags: true,
  build(ctx) {
    const flagChoice = String(ctx.options.flag);
    const baselinePct = Number(ctx.options.baselinePct);
    const liftPct = Number(ctx.options.liftPct);
    const goals = ctx.options.goal === EVERY_GOAL ? GOALS : GOALS.filter((g) => g.event === ctx.options.goal);

    const assigned = ctx.users.flatMap((user, index) => {
      // A returning person has to land in the same experiment as last time.
      const flag = assignedFlag(user.flags, flagChoice, user.returning ? Math.floor(hashUnit(`experiment:${user.distinctId}`) * 1e6) : index);
      return flag ? [{ user, index, key: flag[0], value: flag[1] }] : [];
    });
    if (assigned.length === 0) {
      return { events: [], skipped: "No multivariate flags came back for these users. Create an experiment in PostHog, or check that /flags isn't blocked." };
    }

    const oneFlagRate = buildVariantRates(assigned.map((a) => a.value), baselinePct, liftPct);
    const rateFor = (key: string, variant: string) => {
      if (flagChoice !== ALL_FLAGS) return oneFlagRate(variant);
      const share = variant === "control" ? 0 : liftShare(key, variant);
      return Math.max(0, Math.min(100, baselinePct * (1 + (liftPct / 100) * share)));
    };

    const tally = new Map<string, Map<string, { people: number; converted: number }>>();
    const people: (string | number)[][] = [];

    const events = assigned.flatMap(({ user, index, key, value }) => {
      const variant = String(value);
      const rate = rateFor(key, variant);
      // One draw for the shopping funnel, so nobody buys without a cart.
      const draw = random() * 100;
      const converts = draw < rate;

      const session = new Session(
        ctx,
        { ...user, personProps: { ...user.personProps, pasture_experiment: true } },
        { index, common: { ...deviceFor(user), ...flagAttributionProps({ [key]: value }) } }
      );
      session.add("$feature_flag_called", { $feature_flag: key, $feature_flag_response: value });
      const product = pick(SHOP_PRODUCTS);
      const convert = (event: string) => session.add(event, { ...GOALS.find((g) => g.event === event)?.props(product), experiment_flag: key });

      if (goals.length === 1) {
        if (converts) convert(goals[0].event);
      } else {
        session.add("pasture_product_viewed", productProps(product));
        if (draw < rate * 2.2) session.add("pasture_add_to_cart", { ...productProps(product), qty: 1 });
        if (draw < rate * 1.5) convert("pasture_checkout_started");
        if (converts) convert("pasture_purchase");
        for (const event of ["pasture_signup", "pasture_feature_used", "pasture_form_submitted"]) {
          if (chance(rate)) convert(event);
        }
      }

      const variants = tally.get(key) ?? new Map<string, { people: number; converted: number }>();
      const seen = variants.get(variant) ?? { people: 0, converted: 0 };
      variants.set(variant, { people: seen.people + 1, converted: seen.converted + (converts ? 1 : 0) });
      tally.set(key, variants);
      people.push([user.distinctId, key, variant, converts ? "Yes" : "No"]);
      return session.build();
    });

    const converted = goals.length === 1 ? "Converted" : "Purchased";
    return {
      events,
      tables: [
        { title: "Results by variant", columns: ["Experiment", "Variant", "People", converted, "Rate", "Compared with control"], rows: variantRows(tally) },
        { title: "People", columns: ["Person", "Experiment", "Variant", converted], rows: people },
      ],
    };
  },
};

function variantRows(tally: Map<string, Map<string, { people: number; converted: number }>>): (string | number)[][] {
  return [...tally].flatMap(([key, variants]) => {
    const control = pickControlVariant([...variants.keys()]);
    // Without a real control the first variant stands in, unless it's the only one and there's nothing to compare.
    const controlLabel = control === "control" || control === "false" ? "Control" : variants.size > 1 ? "Baseline" : "–";
    const rate = (variant: string) => variants.get(variant)!.converted / variants.get(variant)!.people;
    return [...variants].sort(([a], [b]) => Number(b === control) - Number(a === control) || a.localeCompare(b)).map(([variant, counts]) => {
      const lift = Math.round((rate(variant) / rate(control!) - 1) * 100);
      const compared = variant === control ? controlLabel : Number.isFinite(lift) ? `${lift >= 0 ? "+" : ""}${lift}%` : "–";
      return [key, variant, counts.people, counts.converted, `${Math.round(rate(variant) * 100)}%`, compared];
    });
  });
}
