import type { DeckDifficulty } from "@/types/workout";

/** No hold on any card asks for more than two minutes. */
export const MAX_HOLD_SECONDS = 120;

/** Holds you can keep up for long: their time is drawn anew on every deal. */
const LONG_HOLD = /^((long )?plank hold|wall sit|wall handstand hold)$/i;

const RANGE: Record<DeckDifficulty, [number, number]> = {
  Beginner: [20, 60],
  Advanced: [30, 90],
  Pro: [45, MAX_HOLD_SECONDS],
};

/** A random time in steps of 5 s, or undefined if the move keeps its own time. */
export function randomHoldSeconds(
  name: string,
  difficulty: DeckDifficulty,
): number | undefined {
  if (!LONG_HOLD.test(name)) return undefined;
  const [min, max] = RANGE[difficulty];
  return min + 5 * Math.floor(Math.random() * ((max - min) / 5 + 1));
}
