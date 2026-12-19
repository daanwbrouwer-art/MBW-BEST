import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMING_SOON_ILLUSTRATION } from "./exerciseAssets";
import { cardImage } from "./warmupArt";
import { WARM_UPS } from "./warmups";

describe("warm-up pictures", () => {
  it("every warm-up card, both genders, has a real picture that exists", () => {
    for (const gender of ["male", "female"] as const)
      for (const deck of Object.values(WARM_UPS))
        for (const move of deck[gender]) {
          const src = cardImage(move, gender);
          expect(src, `${gender} ${move.name}`).not.toBe(
            COMING_SOON_ILLUSTRATION,
          );
          expect(
            existsSync(`public${decodeURI(src)}`),
            `${gender} ${move.name}: ${src}`,
          ).toBe(true);
        }
  });

  it("men's cards never show women's art and the other way round", () => {
    for (const deck of Object.values(WARM_UPS)) {
      for (const m of deck.male)
        expect(cardImage(m, "male")).not.toMatch(/female/);
      for (const m of deck.female)
        expect(cardImage(m, "female")).not.toMatch(/\/male_/);
    }
  });
});
