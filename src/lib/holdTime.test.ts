import { buildLocalDeck, getDeckExerciseConfig } from "@/hooks/use-workout";
import { buildCustomWorkoutSteps } from "@/lib/customWorkoutBuilder";
import { MAX_HOLD_SECONDS, randomHoldSeconds } from "@/lib/holdTime";
import { useWorkoutStore } from "@/store/workout";
import { describe, expect, it } from "vitest";

const LEVELS = ["Beginner", "Advanced", "Pro"] as const;

describe("hold times", () => {
  it("long holds are random per deal and never above two minutes", () => {
    for (const l of LEVELS)
      for (const n of ["Plank Hold", "Long Plank Hold", "Wall Sit", "Wall Handstand Hold"]) {
        const t = Array.from({ length: 200 }, () => randomHoldSeconds(n, l)!);
        expect(new Set(t).size).toBeGreaterThan(5);
        expect(Math.min(...t)).toBeGreaterThanOrEqual(20);
        expect(Math.max(...t)).toBeLessThanOrEqual(MAX_HOLD_SECONDS);
        expect(t.every((s) => s % 5 === 0)).toBe(true);
      }
    expect(randomHoldSeconds("Straddle Planche Attempt", "Pro")).toBeUndefined();
  });

  // Plays all 24 decks card by card, so it gets longer than the default 5 s.
  it("no dealt card, and no Ace, asks for more than two minutes", { timeout: 30_000 }, () => {
    for (const c of ["UpperBody", "LowerBody", "Core", "FullBody"] as const)
      for (const l of LEVELS)
        for (const g of ["male", "female"] as const) {
          if (!getDeckExerciseConfig(c, l, g)) continue;
          const deck = buildLocalDeck("t", 60, c, l, g, undefined, 60);
          const s = useWorkoutStore.getState();
          s.setSelectedDifficulty(l);
          s.setShuffledDeck(deck, deck.length);
          for (let i = 0; i < deck.length; i++) {
            const before = useWorkoutStore.getState().currentCard;
            useWorkoutStore.getState().advanceDeck();
            const now = useWorkoutStore.getState().currentCard!;
            const hold = now.card.holdSeconds ?? 0;
            expect(hold, now.card.exercise).toBeLessThanOrEqual(MAX_HOLD_SECONDS);
            if (now.card.rank === "Ace" && before?.card.holdSeconds)
              expect(hold).toBeGreaterThanOrEqual(before.card.holdSeconds);
          }
        }
  });

  it("the double card in a custom workout stops at two minutes", () => {
    const steps = buildCustomWorkoutSteps(
      Array.from({ length: 12 }, () => ({
        name: "Wall Sit", isIsometric: true, value: 90, eachSide: false,
      })),
    );
    expect(Math.max(...steps.map((s) => s.value))).toBe(MAX_HOLD_SECONDS);
  });
});
