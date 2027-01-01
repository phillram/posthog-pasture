import { lastingUsername } from "../animalNames";
import { hashUnit } from "../random";
import { weekdayVolume } from "../traffic";
import type { SimUser } from "./types";

// People and companies that are the same on every run. The tours send events
// about them and the warehouse feed sends orders and invoices, so both sides
// have to agree on who they are.

export const WEEK_MS = 7 * 86_400_000;
export const DAY_MS = 86_400_000;
export const COHORT_WEEKS = 8;

/** How many regulars join each week. Earlier weeks keep the size they started with. */
export function regularsIn(weekIndex: number): number {
  return weekIndex < Date.UTC(2027, 0, 7) / WEEK_MS ? 20 : 50;
}

/** The profile a person keeps for good. */
function lastingProps(distinctId: string, joinedAt: number): Record<string, unknown> {
  const plan = hashUnit(`plan:${distinctId}`);
  const username = lastingUsername(distinctId);
  return {
    name: username,
    email: `${username}@pasture.test`,
    plan: plan < 0.6 ? "free" : plan < 0.9 ? "pro" : "enterprise",
    signup_date: new Date(joinedAt).toISOString(),
    pasture_simulated: true,
  };
}

/**
 * The same person on every run: `userNumber` in the group that joined in the
 * week `weekStartMs` falls in. Retention needs IDs that come back.
 */
export function regularUser(weekIndex: number, userNumber: number): SimUser {
  const distinctId = `pasture_regular_w${weekIndex}_${String(userNumber).padStart(3, "0")}`;
  return {
    distinctId,
    flags: {},
    returning: true,
    personProps: { ...lastingProps(distinctId, weekIndex * WEEK_MS), pasture_regular: true },
  };
}

/** Odds that a regular shows up on a given day, by weeks since they joined. */
export function returnOdds(weeksSinceJoining: number): number {
  return 12 + 48 * Math.pow(0.7, weeksSinceJoining);
}

/**
 * The regulars who show up on the day that ends at `dayEnd`. Every tour gets
 * the same answer, so a tour that uses them doesn't change who came back.
 */
export function regularsOn(dayEnd: number, mostPerWeek = Infinity): SimUser[] {
  const day = Math.floor(dayEnd / DAY_MS);
  const thisWeek = Math.floor(dayEnd / WEEK_MS);
  const active: SimUser[] = [];
  for (let weeksAgo = 0; weeksAgo < COHORT_WEEKS; weeksAgo++) {
    const week = thisWeek - weeksAgo;
    const odds = (returnOdds(weeksAgo) * weekdayVolume(day)) / 100;
    for (let n = 1; n <= Math.min(mostPerWeek, regularsIn(week)); n++) {
      const user = regularUser(week, n);
      if (hashUnit(`visit:${day}:${user.distinctId}`) < odds) active.push(user);
    }
  }
  return active;
}

/** The same person on every run: visitor `n` of the ones who first came on `day`. */
export function dailyVisitor(day: number, n: number): SimUser {
  const distinctId = `pasture_visitor_${day}_${String(n).padStart(3, "0")}`;
  return { distinctId, flags: {}, returning: true, personProps: lastingProps(distinctId, day * DAY_MS) };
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

/** The company a regular works at, on every run. */
export function companyOf(distinctId: string): (typeof COMPANIES)[number] {
  return COMPANIES[Math.floor(hashUnit(`company:${distinctId}`) * COMPANIES.length)];
}

export const PLAN_PRICE = { starter: 49, growth: 299, enterprise: 1499 } as const;
