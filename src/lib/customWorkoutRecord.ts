// A finished custom-deck workout counts like any other workout: it adds a
// training day to the streak, its reps to Exercise Progress, and a session
// to the on-phone workout log (Home/Profile totals, monthly/yearly recaps).
import { CUSTOM_DECK_CATEGORY } from "@/hooks/use-training-totals";
import { getMovementCategory } from "@/hooks/use-workout";
import { buildSessionRecord, recordSession } from "@/lib/achievementSessionLog";
import { estimateWorkoutCalories } from "@/lib/calories";
import type { CustomWorkoutStep } from "@/lib/customWorkoutBuilder";
import {
  buildAchievementContext,
  processSessionAchievements,
  queuePendingUnlockAnimations,
} from "@/lib/achievementEngine";
import { syncPublicStats } from "@/lib/presence";
import { recordCompletedWorkout } from "@/lib/streak";
import { useWorkoutStore } from "@/store/workout";

export function recordCustomWorkout(params: {
  deckName: string;
  steps: CustomWorkoutStep[];
  startedAt: number;
  gender: "male" | "female";
  body: { weightKg?: number; age?: number; heightCm?: number };
  /** Deck category in the log; Train Together passes PARTY_DECK_CATEGORY. */
  deckCategory?: string;
  /** Achievements unlock for subscribers only (same as solo workouts). */
  isSubscriber?: boolean;
  id?: string;
}): { calories: number; durationSeconds: number } | null {
  const { deckName, steps, startedAt, gender, body } = params;
  const deckCategory = params.deckCategory ?? CUSTOM_DECK_CATEGORY;
  if (steps.length === 0) return null;
  // Same rule as the workout summary page.
  const isGuest =
    useWorkoutStore.getState().guestMode &&
    localStorage.getItem("mbw_user") === null;
  const now = Date.now();

  const repsByExercise = new Map<string, number>();
  for (const s of steps) {
    if (!s.isIsometric) {
      repsByExercise.set(s.name, (repsByExercise.get(s.name) ?? 0) + s.value);
    }
  }

  const durationSeconds = Math.max(0, Math.round((now - startedAt) / 1000));
  const calories = estimateWorkoutCalories(
    steps.map((s) => ({
      movementCategory: getMovementCategory(s.name),
      reps: s.isIsometric ? undefined : s.value,
      holdSeconds: s.isIsometric ? s.value : undefined,
      eachSide: s.eachSide,
      exerciseName: s.name,
    })),
    durationSeconds,
    body,
  );
  const streak = recordCompletedWorkout(isGuest, {
    cardsDrawn: steps.length,
    deckUsed: deckName,
    exercises: [...repsByExercise].map(([name, reps]) => ({ name, reps })),
  });
  recordSession(
    isGuest,
    buildSessionRecord({
      id: params.id ?? `custom-${now}`,
      completedAt: now,
      durationSeconds,
      totalCardsInSession: steps.length,
      deckCategory,
      deckDifficulty: deckCategory,
      deckGender: gender,
      playedCards: steps.map((s) => ({
        rank: s.modifier ?? "Custom",
        suit: "Custom",
        exercise: s.name,
        reps: s.isIsometric ? 0 : s.value,
        holdSeconds: s.isIsometric ? s.value : 0,
      })),
      equipmentSnapshot: {
        weightVest: false,
        resistanceBandLong: false,
        resistanceBandShort: false,
        rings: false,
      },
      caloriesBurned: calories,
    }),
  );

  // Same achievement check as the solo summary; Home plays the animations.
  const { newlyUnlocked } = processSessionAchievements(
    buildAchievementContext(isGuest, streak.data),
    params.isSubscriber ?? false,
  );
  queuePendingUnlockAnimations(isGuest, newlyUnlocked);
  syncPublicStats();
  return { calories, durationSeconds };
}
