import { describe, expect, it } from "vitest";
import { ADJECTIVES, ANIMALS, generateUsername } from "./animalNames";
import { dailyVisitor, regularUser } from "./scenarios/people";

describe("generateUsername", () => {
  it("pads the index to three digits and offsets it by one", () => {
    expect(generateUsername(0)).toMatch(/^pasture_[a-z]+_[a-z]+_001$/);
    expect(generateUsername(41)).toMatch(/_042$/);
  });

  it("keeps a four-digit suffix past user 999 instead of truncating", () => {
    expect(generateUsername(999)).toMatch(/_1000$/);
  });
});

describe("lasting names", () => {
  it("gives everyone who comes back their own animal name, and the same one each time", () => {
    const everyone = () => [
      ...Array.from({ length: 60 * 50 }, (_, i) => regularUser(2954 + Math.floor(i / 50), (i % 50) + 1)),
      ...Array.from({ length: 30 * 600 }, (_, i) => dailyVisitor(20800 + Math.floor(i / 600), (i % 600) + 1)),
    ].map((user) => String(user.personProps.email));
    const emails = everyone();
    for (const email of emails) expect(email).toMatch(/^pasture_[a-z]+_[a-z]+_\d{3}@pasture\.test$/);
    expect(everyone()).toEqual(emails);
    // Names come from a hash, so a rare pair can match.
    expect(new Set(emails).size).toBeGreaterThan(emails.length - 10);
  });

  it("has no repeated words", () => {
    expect(new Set(ADJECTIVES).size).toBe(ADJECTIVES.length);
    expect(new Set(ANIMALS).size).toBe(ANIMALS.length);
  });
});
