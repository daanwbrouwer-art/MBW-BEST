import { existsSync } from "node:fs";
import { poolForCategory } from "@/lib/trainTogetherDraw";
import { describe, expect, it } from "vitest";
import { customExerciseImage, deckImage, getGenderCatalog } from "./genderCatalog";

describe("pictures by exercise name", () => {
  for (const gender of ["female", "male"] as const) {
    it(`${gender}: every deck exercise shows its own deck picture`, () => {
      for (const ex of getGenderCatalog(gender)) {
        expect(ex.imagePath, ex.name).toBeDefined();
        expect(customExerciseImage(ex.name, gender), ex.name).toBe(ex.imagePath);
      }
    });

    it(`${gender}: every party exercise has a real deck picture`, () => {
      const pool = poolForCategory("FullBody");
      expect(pool.length).toBeGreaterThan(75);
      for (const ex of pool) {
        const image = deckImage(ex.name, gender);
        expect(image, ex.name).toBeDefined();
        expect(existsSync(`public${decodeURI(image as string)}`), ex.name).toBe(true);
      }
      expect(pool.some((ex) => /joker|combo/i.test(ex.name))).toBe(false);
    });
  }
});
