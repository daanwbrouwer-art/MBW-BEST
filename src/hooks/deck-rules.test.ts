import { msUntilNotificationPrompt } from "@/hooks/use-notifications";
import { buildLocalDeck, getDeckExerciseConfig } from "@/hooks/use-workout";
import { describe, expect, it } from "vitest";

const cats = ["UpperBody", "LowerBody", "Core", "FullBody"] as const;
const levels = ["Beginner", "Advanced", "Pro"] as const;

function allCards() {
  const cards: any[] = [];
  for (const g of ["male", "female"] as const)
    for (const c of cats)
      for (const l of levels)
        if (getDeckExerciseConfig(c, l, g))
          cards.push(
            ...buildLocalDeck("t", 60, c, l, g, undefined, 60).map(
              (d: any) => ({ ...d, level: l }),
            ),
          );
  return cards;
}

describe("per-exercise deck rules", () => {
  const cards = allCards();
  it("caps elite moves and lifts easy ones", () => {
    for (const d of cards) {
      if (/one-arm push-up|muscle-up/i.test(d.exerciseName))
        expect(d.reps).toBeLessThanOrEqual(5);
      if (/pistol/i.test(d.exerciseName) && !d.holdSeconds)
        expect(d.reps).toBeLessThanOrEqual(8);
      if (/calf raise/i.test(d.exerciseName))
        expect(d.reps).toBeGreaterThanOrEqual(10);
    }
  });
  it("times every hold-named number card in seconds", () => {
    for (const d of cards)
      if (/\bhold\b/i.test(d.exerciseName) && d.rank !== "Queen" && !d.isJoker)
        expect(d.holdSeconds, d.exerciseName).toBeGreaterThan(0);
  });
  it("marks one-sided moves each side", () => {
    for (const d of cards)
      if (
        /^(one-arm push-up|alternating lunge|side plank)$/i.test(d.exerciseName)
      )
        expect(d.eachSide || d.eachLeg, d.exerciseName).toBe(true);
  });
  it("keeps Beginner Jokers to 5 reps a move", () => {
    for (const d of cards)
      if (d.isJoker && d.level === "Beginner")
        for (const s of d.jokerComboList ?? [])
          if (!/hold|plank/i.test(s.exerciseName))
            expect(s.reps).toBeLessThanOrEqual(5);
  });
});

describe("notification prompt timing", () => {
  it("waits 5 minutes on the first day, then shows; never after an answer", () => {
    localStorage.clear();
    const t0 = new Date(2026, 11, 20, 10, 0).getTime();
    expect(msUntilNotificationPrompt(t0)).toBe(5 * 60 * 1000);
    expect(msUntilNotificationPrompt(t0 + 6 * 60 * 1000)).toBe(0);
    expect(
      msUntilNotificationPrompt(new Date(2026, 11, 21, 8, 0).getTime()),
    ).toBe(0);
    localStorage.setItem("mbw_notifications", "{}");
  });
});
