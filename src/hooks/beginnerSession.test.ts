import { describe, expect, it } from "vitest";
import { buildLocalDeck, easyFirstCard, placeKingsUsefully } from "@/hooks/use-workout";

const card = (exerciseName: string, rank: string, reps: number, extra = {}) =>
  ({ id: rank + exerciseName, rank, suit: "Spades", exerciseName, reps, isAce: false, isKing: false, isJoker: false, ...extra }) as never;

describe("Beginner session rules", () => {
  it("every Beginner deal opens on an easy card", () => {
    for (const g of ["male", "female"] as const)
      for (const c of ["UpperBody", "LowerBody", "Core", "FullBody"] as const)
        for (let s = 0; s < 20; s++) {
          const first = buildLocalDeck(`s${s}`, 20, c, "Beginner", g, undefined, 10)[0]!;
          expect(Number(first.rank), `${g} ${c} ${first.exerciseName} ${first.rank}`).toBeLessThanOrEqual(6);
        }
  });
  it("moves an easy card to the front", () => {
    const out = easyFirstCard([card("A", "10", 10), card("B", "Queen", 5), card("C", "3", 3), card("D", "9", 9)]);
    expect((out[0] as { exerciseName: string }).exerciseName).toBe("C");
  });
  it("a King after a 3-rep card moves on to a bigger card", () => {
    const king = card("", "King", 0, { isKing: true });
    const out = placeKingsUsefully([card("A", "3", 3), king, card("B", "8", 8), card("C", "5", 5)]);
    expect(out.map((c) => (c as { rank: string }).rank)).toEqual(["3", "8", "King", "5"]);
  });
});
