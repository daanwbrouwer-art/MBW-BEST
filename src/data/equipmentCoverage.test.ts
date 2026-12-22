import { describe, expect, it } from "vitest";
import { getSuggestionsForOwned } from "@/data/equipmentMapping";
import { buildLocalDeck, getDeckExerciseConfig } from "@/hooks/use-workout";

const ALL = ["elastic", "parallel_bars", "vest", "rings"] as const;

describe("equipment tips", () => {
  it("every Advanced and Pro exercise has at least one tip", () => {
    const missing = new Set<string>();
    for (const g of ["male", "female"] as const)
      for (const c of ["UpperBody", "LowerBody", "Core", "FullBody"] as const)
        for (const l of ["Advanced", "Pro"] as const) {
          if (!getDeckExerciseConfig(c, l, g)) continue;
          for (let s = 0; s < 5; s++)
            for (const d of buildLocalDeck(`t${s}`, 60, c, l, g, undefined, 60)) {
              const name = (d as { exerciseName?: string; isJoker?: boolean })
                .exerciseName;
              if (!name || (d as { isJoker?: boolean }).isJoker) continue;
              if (!getSuggestionsForOwned(name, [...ALL]).length) missing.add(name);
            }
        }
    expect([...missing]).toEqual([]);
  }, 30_000); // deals 5 full decks x 16 decks
});
