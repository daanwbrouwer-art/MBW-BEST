// Tester feedback of 25 December 2026: these points must stay fixed.
import { describe, expect, it } from "vitest";
import { buildLocalDeck, getDeckExerciseConfig } from "@/hooks/use-workout";
import { estimateWorkoutCalories } from "@/lib/calories";

const CATEGORIES = ["UpperBody", "LowerBody", "Core", "FullBody"] as const;
const LEVELS = ["Beginner", "Advanced", "Pro"] as const;
const GENDERS = ["male", "female"] as const;

/** Every exercise name in a deck's data, jokers and substitutes included. */
const names = (
  c: (typeof CATEGORIES)[number],
  l: (typeof LEVELS)[number],
  g: (typeof GENDERS)[number],
) =>
  [
    ...JSON.stringify(getDeckExerciseConfig(c, l, g) ?? {}).matchAll(
      /"exerciseName":"([^"]+)"/g,
    ),
  ].map((m) => m[1]);

describe("tester feedback 25 December", () => {
  it("archer push-ups and paused pull-ups are Pro only", () => {
    for (const g of GENDERS)
      for (const c of CATEGORIES) {
        const list = names(c, "Advanced", g).join("|");
        expect(list).not.toMatch(/archer push-up/i);
      }
    expect(names("UpperBody", "Advanced", "female").join("|")).not.toMatch(
      /with pause/i,
    );
    for (const g of GENDERS)
      expect(names("UpperBody", "Pro", g)).toContain("Archer Push-up");
    expect(names("UpperBody", "Pro", "female")).toContain("Pull-up with Pause");
  });

  it("the women's Advanced pull cards vary", () => {
    const cards = getDeckExerciseConfig("UpperBody", "Advanced", "female")!.suits
      .Diamonds.cardMap;
    expect(new Set(Object.values(cards).map((c) => c.exerciseName))).toEqual(
      new Set([
        "Pull-up",
        "Close Grip Pull-up",
        "Close Grip Chin-up",
        "Negative Pull-up",
        "Chin-up",
        "Assisted Pull-up",
      ]),
    );
  });

  it("no L-sit hold in the upper body decks", () => {
    for (const g of GENDERS)
      for (const l of LEVELS)
        expect(names("UpperBody", l, g)).not.toContain("L-sit Hold");
  });

  it("no shortened BSS on any card", () => {
    for (const g of GENDERS)
      for (const c of CATEGORIES)
        for (const l of LEVELS)
          expect(names(c, l, g).filter((n) => /\bBSS\b/.test(n))).toEqual([]);
  });

  it("the new push-up challenge really asks for its 12 reps", () => {
    for (const g of GENDERS) {
      const queen = buildLocalDeck(
        "t", 60, "UpperBody", "Advanced", g, undefined, 60,
      ).find((c) => (c as { id?: string }).id === "Spades-Queen") as
        | { reps: number; exerciseName: string }
        | undefined;
      if (queen) expect(queen).toMatchObject({ exerciseName: "Normal Push-up", reps: 12 });
    }
  });
});

describe("calories include the recovery between cards", () => {
  const cards = Array.from({ length: 50 }, () => ({
    movementCategory: "Push" as const,
    reps: 7,
  }));
  const body = { weightKg: 70, age: 30, heightCm: 175 };

  it("50 cards in 45 minutes is a real workout, not 48 kcal", () => {
    const kcal = estimateWorkoutCalories(cards, 45 * 60, body);
    expect(kcal).toBeGreaterThan(250);
    expect(kcal).toBeLessThan(400);
  });
  it("a long break adds nothing", () => {
    expect(estimateWorkoutCalories(cards, 5 * 3600, body)).toBe(
      estimateWorkoutCalories(cards, 2 * 3600, body),
    );
  });
  it("tapping through stays capped by the clock", () => {
    expect(estimateWorkoutCalories(cards, 60, body)).toBeLessThanOrEqual(14);
  });
});
