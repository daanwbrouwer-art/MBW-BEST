import { describe, expect, it } from "vitest";
import { WARM_UPS, WARM_UP_TIPS, warmUpSeconds } from "./warmups";

describe("warm-up decks", () => {
  for (const [category, deck] of Object.entries(WARM_UPS)) {
    for (const gender of ["male", "female"] as const) {
      it(`${category} ${gender}: 5–10 moves, 5–8 minutes, head-to-toe start`, () => {
        const moves = deck[gender];
        expect(moves.length).toBeGreaterThanOrEqual(5);
        expect(moves.length).toBeLessThanOrEqual(10);
        expect(warmUpSeconds(moves)).toBeGreaterThanOrEqual(300);
        expect(warmUpSeconds(moves)).toBeLessThanOrEqual(480);
        expect(moves[1].name).toBe("Neck & Shoulder Rolls");
      });
    }
  }

  it("every section and gender gets its own tips", () => {
    const focus = Object.values(WARM_UP_TIPS).flatMap((t) => [
      t.focus.male.title,
      t.focus.female.title,
    ]);
    expect(new Set(focus).size).toBe(8);
    const prepares = Object.values(WARM_UP_TIPS).map((t) => t.prepares);
    expect(new Set(prepares).size).toBe(4);
    const training = Object.values(WARM_UP_TIPS).map((t) => t.training.join());
    expect(new Set(training).size).toBe(4);
  });
});
