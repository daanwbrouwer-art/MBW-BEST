import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMING_SOON_ILLUSTRATION, resolveExerciseIllustration } from "@/data/exerciseAssets";
import { HIDDEN_EXERCISES, isDeckComingSoon } from "@/data/hiddenExercises";
import { buildLocalDeck, getDeckExerciseConfig } from "@/hooks/use-workout";

const fileExists = (src: string) =>
  existsSync(join(process.cwd(), "public", decodeURI(src.replace(/^\//, "").split("?")[0]!)));

const CATS = ["UpperBody", "LowerBody", "Core", "FullBody"] as const;
const LEVELS = ["Beginner", "Advanced", "Pro"] as const;

describe("hidden exercises", () => {
  it("every visible women's card has an existing picture", () => {
    const missing: string[] = [];
    for (const c of CATS)
      for (const l of LEVELS) {
        const cfg = getDeckExerciseConfig(c, l, "female");
        if (!cfg) continue;
        for (const s of Object.values(cfg.suits))
          for (const e of [...Object.values(s.cardMap), s.queen]) {
            if (e.illustrationComingSoon) continue;
            const src = e.imagePath ?? resolveExerciseIllustration(e.exerciseName, "female");
            if (src === COMING_SOON_ILLUSTRATION || !fileExists(src))
              missing.push(`${c} ${l}: ${e.exerciseName} (${src})`);
          }
      }
    expect(missing).toEqual([]);
  });

  it("every visible men's card has a real picture (no coming-soon placeholder)", () => {
    const missing: string[] = [];
    for (const c of CATS)
      for (const l of LEVELS) {
        const deck = buildLocalDeck("t", 52, c, l, "male") as any[];
        for (const card of deck) {
          if (card.isAce || card.isKing) continue;
          const src = card.imagePath ?? resolveExerciseIllustration(card.exerciseName, "male");
          if (card.illustrationComingSoon || src === COMING_SOON_ILLUSTRATION || !fileExists(src))
            missing.push(`${c} ${l}: ${card.exerciseName}`);
        }
      }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("no hidden exercise ends up in a built deck, and decks stay full", () => {
    for (const c of CATS)
      for (const l of LEVELS) {
        const deck = buildLocalDeck("t", 52, c, l, "female");
        if (isDeckComingSoon(c, l, "female")) {
          expect(deck).toEqual([]);
          continue;
        }
        expect(deck.length).toBeGreaterThanOrEqual(40);
        for (const card of deck)
          expect(HIDDEN_EXERCISES.female.has(card.exerciseName)).toBe(false);
      }
  });

  it("women's Core Pro is open and every card has its own picture", () => {
    expect(isDeckComingSoon("Core", "Pro", "female")).toBe(false);
    const cfg = getDeckExerciseConfig("Core", "Pro", "female")!;
    const names = new Map<string, string>(); // picture -> move
    for (const s of Object.values(cfg.suits))
      for (const e of [...Object.values(s.cardMap), s.queen]) {
        expect(names.get(e.imagePath!) ?? e.exerciseName).toBe(e.exerciseName);
        names.set(e.imagePath!, e.exerciseName);
      }
  });

  it("every deck picture path, jokers included, points at a real file", () => {
    const missing: string[] = [];
    for (const g of ["female", "male"] as const)
      for (const c of CATS)
        for (const l of LEVELS) {
          const cfg = getDeckExerciseConfig(c, l, g);
          for (const j of cfg?.joker?.comboList ?? []) {
            const src = j.imagePath ?? resolveExerciseIllustration(j.exerciseName, g);
            if (src === COMING_SOON_ILLUSTRATION || !fileExists(src))
              missing.push(`${g} ${c} ${l} joker: ${j.exerciseName} (${src})`);
          }
        }
    expect(missing).toEqual([]);
  });

  it("the women's split squat names match their pictures", () => {
    for (const [c, l] of [["LowerBody", "Advanced"], ["FullBody", "Pro"]] as const)
      for (const s of Object.values(getDeckExerciseConfig(c, l, "female")!.suits))
        for (const e of Object.values(s.cardMap)) {
          if (e.exerciseName === "Split Squat") expect(e.imagePath).toMatch(/bulgarian_split_squat/);
          if (e.exerciseName === "Bulgarian Split Squat") expect(e.imagePath).toMatch(/elevated_bg/);
        }
  });

  it("men's Upper Advanced Diamonds keeps pulling on 10+ (no Row swapped in)", () => {
    const d = getDeckExerciseConfig("UpperBody", "Advanced", "male")!.suits.Diamonds!;
    const top = [10, 11, 12].map((r) => d.cardMap[r]!.exerciseName).concat(d.queen.exerciseName);
    expect(top.filter((n) => n.includes("Row"))).toEqual([]);
  });
});
