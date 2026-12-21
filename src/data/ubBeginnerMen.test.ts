import { describe, expect, it } from "vitest";
import { buildLocalDeck } from "@/hooks/use-workout";

describe("men's Upper Body Beginner (from the beginner PDF)", () => {
  const deck = buildLocalDeck(
    "s1",
    60,
    "UpperBody",
    "Beginner",
    "male",
    undefined,
    60,
  ) as {
    exerciseName: string;
    eachSide?: boolean;
    imagePath?: string;
  }[];
  it("one-arm moves say each side", () => {
    for (const n of [
      "Doorframe Row",
      "Wall Shoulder Tap",
      "Incline Shoulder Tap",
    ])
      expect(deck.find((c) => c.exerciseName === n)?.eachSide).toBe(true);
  });
  it("no bench dips or floor shoulder-tap push-ups on the number cards", () => {
    const names = deck.map((c) => c.exerciseName);
    expect(names).not.toContain("Shoulder Tap Push-up");
    expect(names).not.toContain("Elevated Bench Dip");
  });
});
