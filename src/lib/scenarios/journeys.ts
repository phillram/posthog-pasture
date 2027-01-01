import { FLOWS, findFlow } from "../journeys";
import { pick } from "../random";
import { SHOP_PRODUCTS } from "../shopCatalog";
import { buildPersonProps, flagAttributionProps, randomProfilePreset, type ProfilePreset } from "../simulatedUsers";
import type { FlagValue } from "../posthogIngest";
import { Session, deviceFor } from "./session";
import type { Scenario } from "./types";

/** The flags one person is exposed to, from the "Flag calls" answer. */
function exposedFlags(flags: Record<string, FlagValue>, choice: string): Record<string, FlagValue> {
  if (choice === "*all") return flags;
  if (choice === "*simple") return Object.fromEntries(Object.entries(flags).filter(([, value]) => typeof value !== "string"));
  return choice in flags ? { [choice]: flags[choice] } : {};
}

export const journeys: Scenario = {
  id: "journeys",
  label: "User journeys",
  emoji: "🛤️",
  description: "People shop, sign up, search and ask for help, one journey each.",
  sends: [
    "Logins, pageviews and actions in order, so funnels and paths fill in",
    "A call for each feature flag you choose",
    "A profile for each person, with their plan, country and sign-up date",
  ],
  destinations: [
    { label: "New funnel", path: "/insights/new?insight=FUNNELS" },
    { label: "New paths insight", path: "/insights/new?insight=PATHS" },
    { label: "Feature flags", path: "/feature_flags" },
  ],
  options: [
    { id: "flows", type: "multi", label: "Journeys", help: "People are split evenly across the ones you pick.", choices: FLOWS.map((f) => ({ value: f.id, label: `${f.emoji} ${f.label}`, help: f.description })), default: FLOWS.map((f) => f.id) },
    { id: "profile", type: "select", label: "Kind of customer", help: "Sets each person's plan and how active they are.", choices: [{ value: "casual", label: "Casual, on the free plan" }, { value: "power_user", label: "Power user, on the pro plan" }, { value: "enterprise", label: "Enterprise, with seats" }, { value: "mixed", label: "A mix" }], default: "casual" },
    { id: "flags", type: "flag", label: "Flag calls", help: "Which flags each person's app checks. Checking an experiment's flag adds them to that experiment.", choices: [{ value: "*all", label: "Every flag" }, { value: "*simple", label: "Only flags without variants" }, { value: "*none", label: "No flags" }], default: "*simple" },
  ],
  defaultUsers: 50,
  maxUsers: 500,
  daily: { users: 50, options: { profile: "mixed" } },
  returning: { from: "regulars", pct: 80 },
  needsFlags: true,
  build(ctx) {
    const flows = (ctx.options.flows as string[]).flatMap((id) => findFlow(id) ?? []);
    const profile = String(ctx.options.profile);
    const people: (string | number)[][] = [];
    const flowCounts = new Map<string, number>();

    // Someone PostHog already knows can't sign up again.
    const known = ctx.users.filter((user) => user.returning);
    const strangers = ctx.users.filter((user) => !user.returning);

    const events = ctx.users.flatMap((_, index) => {
      const flow = flows[index % flows.length];
      const [first, second] = flow.id === "new_signup" ? [strangers, known] : [known, strangers];
      const user = (first.shift() ?? second.shift())!;
      const flags = exposedFlags(user.flags, String(ctx.options.flags));
      const preset = profile === "mixed" ? randomProfilePreset() : (profile as ProfilePreset);
      const session = new Session(
        ctx,
        { ...user, personProps: { ...(user.returning ? user.personProps : buildPersonProps(preset, user.distinctId, ctx.now)), pasture_journey: true } },
        {
          index,
          common: {
            ...deviceFor(user),
            pasture_journey_flow: flow.id,
            pasture_journey_user_index: index,
            ...flagAttributionProps(flags),
          },
        }
      );
      for (const [key, value] of Object.entries(flags)) {
        session.add("$feature_flag_called", { $feature_flag: key, $feature_flag_response: value });
      }
      const product = pick(SHOP_PRODUCTS);
      for (const step of flow.steps) session.add(step.event, { ...step.props, ...step.dynamicProps?.(product) });

      const built = session.build();
      flowCounts.set(flow.label, (flowCounts.get(flow.label) ?? 0) + 1);
      people.push([user.distinctId, flow.label, built.length]);
      return built;
    });

    return {
      events,
      tables: [
        { title: "Journeys", columns: ["Journey", "People"], rows: [...flowCounts] },
        { title: "People", columns: ["Person", "Journey", "Events"], rows: people },
      ],
    };
  },
};
