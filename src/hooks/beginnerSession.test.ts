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
  // A 5-card session is often dealt no easy card, and excluding the opening
  // exercise used to leave whatever came next, often a Queen.
  it("short sessions and exclusions still open on an easy card", () => {
    for (const g of ["male", "female"] as const)
      for (const c of ["UpperBody", "LowerBody", "Core", "FullBody"] as const)
        for (let s = 0; s < 40; s++) {
          const deal = buildLocalDeck(`s${s}`, 52, c, "Beginner", g, undefined, 5);
          expect(new Set(deal.map((k) => k.id)).size, "no card twice").toBe(deal.length);
          expect(Number(deal[0]!.rank), `${g} ${c}`).toBeLessThanOrEqual(6);
          const left = deal.filter((k) => k.isAce || k.isKing || k.isJoker || k.exerciseName !== deal[0]!.exerciseName);
          const first = easyFirstCard(left.slice(0, 5), left.slice(5))[0]!;
          expect(Number(first.rank), `${g} ${c} after excluding`).toBeLessThanOrEqual(6);
        }
  });
  it("trades in an easier card of the same exercise when a deal has none", () => {
    const spare = [card("C", "2", 2), card("B", "4", 4)];
    const out = easyFirstCard([card("A", "10", 10), card("B", "9", 9)], spare);
    expect(out.map((c) => (c as { exerciseName: string }).exerciseName)).toEqual(["B", "A"]);
    expect((out[0] as { rank: string }).rank).toBe("4");
    expect(spare.map((c) => (c as { rank: string }).rank)).toEqual(["2", "9"]);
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
