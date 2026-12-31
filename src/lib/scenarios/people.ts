import { hashUnit } from "../random";
import type { SimUser } from "./types";

// People and companies that are the same on every run. The tours send events
// about them and the warehouse feed sends orders and invoices, so both sides
// have to agree on who they are.

export const WEEK_MS = 7 * 86_400_000;
export const COHORT_WEEKS = 8;

/**
 * The same person on every run: `userNumber` in the group that joined in the
 * week `weekStartMs` falls in. Retention needs IDs that come back.
 */
export function regularUser(weekIndex: number, userNumber: number): SimUser {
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

export const COMPANIES = [
  "Bramble & Co", "Quill Logistics", "Burrow Bank", "Thicket Travel", "Acorn Health", "Mossy Media",
  "Hollow Tree Homes", "Fernway Foods", "Dewdrop Design", "Nightfall Games", "Hedgerow HR", "Root & Stem",
].map((name, i) => ({
  key: `pasture_company_${String(i + 1).padStart(2, "0")}`,
  name,
  industry: ["retail", "logistics", "finance", "travel", "healthcare", "media"][i % 6],
  plan: (["starter", "growth", "enterprise"] as const)[i % 3],
  employees: [12, 45, 180, 600][i % 4],
}));

export const PLAN_PRICE = { starter: 49, growth: 299, enterprise: 1499 } as const;
