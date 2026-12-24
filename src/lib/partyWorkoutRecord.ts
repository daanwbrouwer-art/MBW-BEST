// A finished Train Together party counts as a workout for each player: the
// cards they did go to their streak, achievements, totals and the saved
// workout history (so friends see it too). Which cards were yours is
// remembered on this phone while the party runs.
import { PARTY_DECK_CATEGORY } from "@/hooks/use-training-totals";
import type { CustomWorkoutStep } from "@/lib/customWorkoutBuilder";
import { recordCustomWorkout } from "@/lib/customWorkoutRecord";
import { remoteBackend } from "@/lib/remoteBackend";

const ownedKey = (sessionId: string) => `mbw_tt_owned_${sessionId}`;
const doneKey = (sessionId: string) => `mbw_tt_recorded_${sessionId}`;

function readOwned(sessionId: string): Record<number, boolean> {
  try {
    return JSON.parse(localStorage.getItem(ownedKey(sessionId)) ?? "{}");
  } catch {
    return {};
  }
}

/** Notes who did card `index` (called whenever a card gets its owner). */
export function noteCardOwner(sessionId: string, index: number, mine: boolean): void {
  const owned = readOwned(sessionId);
  if (owned[index] === mine) return;
  owned[index] = mine;
  localStorage.setItem(ownedKey(sessionId), JSON.stringify(owned));
}

/** The steps that were yours, in order. */
export function myPartySteps(sessionId: string, steps: CustomWorkoutStep[]): CustomWorkoutStep[] {
  const owned = readOwned(sessionId);
  return steps.filter((_, i) => owned[i] === true);
}

/** Records the party once per phone; returns false if there was nothing to record. */
export function recordPartyWorkout(params: {
  sessionId: string;
  steps: CustomWorkoutStep[];
  startedAt: number;
  gender: "male" | "female";
  body: { weightKg?: number; age?: number; heightCm?: number };
  isSubscriber: boolean;
}): boolean {
  const { sessionId } = params;
  if (localStorage.getItem(doneKey(sessionId))) return false;
  const mine = myPartySteps(sessionId, params.steps);
  localStorage.setItem(doneKey(sessionId), "1");
  localStorage.removeItem(ownedKey(sessionId));
  if (mine.length === 0) return false;

  const saved = recordCustomWorkout({
    deckName: PARTY_DECK_CATEGORY,
    steps: mine,
    startedAt: params.startedAt,
    gender: params.gender,
    body: params.body,
    deckCategory: PARTY_DECK_CATEGORY,
    isSubscriber: params.isSubscriber,
    id: `party-${sessionId}`,
  });
  if (!saved) return false;

  const reps = mine.filter((s) => !s.isIsometric).reduce((a, s) => a + s.value, 0);
  const repsByExercise = new Map<string, number>();
  for (const s of mine)
    if (!s.isIsometric) repsByExercise.set(s.name, (repsByExercise.get(s.name) ?? 0) + s.value);
  const zero = BigInt(0);
  remoteBackend
    .saveWorkoutHistory({
      id: crypto.randomUUID(),
      completedAt: BigInt(Date.now()),
      userId: "anonymous" as never,
      deckId: "train-together",
      totalReps: BigInt(reps),
      kingCardsDrawn: BigInt(mine.filter((s) => s.modifier === "half").length),
      aceCardsDrawn: BigInt(mine.filter((s) => s.modifier === "double").length),
      jokerCardsDrawn: zero,
      durationSeconds: BigInt(saved.durationSeconds),
      cardsCompleted: BigInt(mine.length),
      caloriesBurned: BigInt(saved.calories),
      repsBySuit: { hearts: zero, spades: zero, clubs: zero, diamonds: zero },
      isValid: true,
      avgTimePerCard: saved.durationSeconds / mine.length,
      repsByExercise: [...repsByExercise].map(([n, r]): [string, bigint] => [n, BigInt(r)]),
      holdSeconds: mine.filter((s) => s.isIsometric).reduce((a, s) => a + s.value, 0),
    })
    .catch(() => {});
  return true;
}
