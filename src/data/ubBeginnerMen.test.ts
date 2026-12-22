import { describe, expect, it } from "vitest";
import { buildLocalDeck } from "@/hooks/use-workout";

// Men's and women's Upper Body Beginner share the beginner-PDF design.
describe.each(["male", "female"] as const)("%s Upper Body Beginner", (gender) => {
  const deck = buildLocalDeck("s1", 60, "UpperBody", "Beginner", gender, undefined, 60) as {
    exerciseName: string;
    eachSide?: boolean;
  }[];
  const names = deck.map((c) => c.exerciseName);
  it("one-arm moves say each side", () => {
    for (const n of ["Doorframe Row", "Wall Shoulder Tap", "Incline Shoulder Tap"])
      expect(deck.find((c) => c.exerciseName === n)?.eachSide).toBe(true);
  });
  it("starts easy: wall push-ups, no bar work", () => {
    expect(names).toContain("Wall Push-up");
    for (const n of ["Shoulder Tap Push-up", "Elevated Bench Dip", "Chin-up Negative", "Dead Hang", "Pike Push-up"])
      expect(names).not.toContain(n);
  });
});
