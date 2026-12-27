import { getDeckExerciseList, type WorkoutGender } from "@/hooks/use-workout";
import type { DeckCategory, DeckDifficulty } from "@/types/workout";

// shortcut: equipment is inferred from exercise names (the deck data has no
// per-exercise equipment field for bars/benches); add an explicit field if a
// name ever misleads these patterns.
const RULES: { label: string; test: (name: string) => boolean }[] = [
  {
    label: "pull-up bar",
    test: (n) =>
      /pull-up|chin-up|hanging|toes to bar|muscle-up|knee raise|knee tuck|windshield|front lever|\brow\b/i.test(
        n,
      ) && !/doorframe|superman|seated|incline row|horizontal row|row hold/i.test(n),
  },
  // Low rows work under a sturdy table at home as well as on a low bar.
  {
    label: "low bar or table",
    test: (n) => /incline row|horizontal row|row hold/i.test(n),
  },
  {
    label: "dip bars",
    test: (n) => /dip/i.test(n) && !/bench|hip dip/i.test(n),
  },
  {
    label: "bench or step",
    test: (n) =>
      /bench|step-up|box|elevated|decline|bss|bulgarian|dragon flag|copenhagen|hip thrust|incline/i.test(
        n,
      ),
  },
  { label: "vertical pole", test: (n) => /human flag/i.test(n) },
];

/** What a deck level needs beyond bodyweight, e.g. ["pull-up bar", "dip bars"]. */
export function deckEquipment(
  category: DeckCategory,
  difficulty: DeckDifficulty,
  gender: WorkoutGender,
): string[] {
  const names = getDeckExerciseList(category, difficulty, gender);
  return RULES.filter((r) => names.some(r.test)).map((r) => r.label);
}
