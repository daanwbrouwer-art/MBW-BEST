import { describe, expect, it } from "vitest";
import { composeSession } from "./sessionComposer";
import { pushSession, recentWeights, sessionKeys } from "./sessionHistory";

const SUITS = ["Hearts", "Spades", "Clubs", "Diamonds"];
const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "Queen"];
const deck = SUITS.flatMap((suit) =>
  RANKS.map((rank) => {
    const r = rank === "Queen" ? 12 : Number(rank);
    const tier = r <= 5 ? "Easy" : r <= 9 ? "Mid" : "Hard";
    return { suit, rank, exerciseName: `${suit} ${tier}`, isAce: false, isKing: false, isJoker: false };
  }),
);
const ace = { suit: "Hearts", rank: "Ace", exerciseName: "", isAce: true, isKing: false, isJoker: false };

describe("composeSession", () => {
  it("keeps modifiers in place, balances suits, keeps Queens rare", () => {
    let queens = 0;
    for (let run = 0; run < 200; run++) {
      const window = [deck[0]!, ace, ...deck.slice(1, 9)];
      const { window: w, spare } = composeSession(window, deck.slice(9));
      expect(w[1]).toBe(ace);
      const regular = w.filter((c) => !c.isAce);
      expect(new Set(regular).size).toBe(9);
      const perSuit = SUITS.map((s) => regular.filter((c) => c.suit === s).length);
      expect(Math.max(...perSuit) - Math.min(...perSuit)).toBeLessThanOrEqual(1);
      const q = regular.filter((c) => c.rank === "Queen").length;
      expect(q).toBeLessThanOrEqual(2);
      queens += q;
      expect(regular.length + spare.length).toBe(deck.length);
    }
    // A random 9 of 48 cards holds 0.75 Queens on average.
    expect(queens / 200).toBeLessThanOrEqual(0.75);
  });

  it("avoids the cards of the last workouts", () => {
    let history: string[][] = [];
    let repeats = 0;
    let total = 0;
    for (let s = 0; s < 60; s++) {
      const { window } = composeSession(deck.slice(0, 8), deck.slice(8), recentWeights(history));
      const keys = sessionKeys(window);
      if (history[0]) {
        repeats += keys.filter((k) => history[0]!.includes(k)).length;
        total += keys.length;
      }
      history = pushSession(history, keys);
    }
    // Without memory about 8/48 = 17% of cards would repeat; with it, ~none.
    expect(repeats / total).toBeLessThan(0.05);
  });
});
