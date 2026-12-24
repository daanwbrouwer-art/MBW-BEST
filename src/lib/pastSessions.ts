// One list of finished workouts for Profile's Past Sessions and calendar:
// the account's saved history plus what only lives on this phone (custom
// decks; everything for guests). Same split as useTrainingTotals, so a
// workout is never listed twice.
import type { WorkoutHistoryEntry } from "@/backend";
import type { AchievementSessionRecord } from "@/lib/achievementSessionLog";

export interface PastSession {
  id: string;
  at: number;
  title: string;
  reps: number;
  holdSeconds: number;
  cards: number;
  calories: number;
  durationSeconds: number;
  /** Exercise names, with reps when known (0 = timed or unknown). */
  exercises: [string, number][];
}

const CATEGORY_LABEL: Record<string, string> = {
  UpperBody: "Upper Body",
  LowerBody: "Lower Body",
  Core: "Core",
  FullBody: "Full Body",
};

export function deckTitle(deckId: string): string {
  if (deckId === "train-together" || deckId === "Train Together") return "Train Together";
  if (deckId === "Custom") return "Custom workout";
  const [cat, level] = deckId.split("-");
  if (cat && CATEGORY_LABEL[cat]) return level ? `${CATEGORY_LABEL[cat]} · ${level}` : CATEGORY_LABEL[cat];
  return "Workout";
}

/** Local calendar day, "YYYY-MM-DD". */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function buildPastSessions(
  history: WorkoutHistoryEntry[] | undefined,
  local: AchievementSessionRecord[],
  isGuest: boolean,
): PastSession[] {
  const out: PastSession[] = [];
  for (const h of isGuest ? [] : (history ?? [])) {
    out.push({
      id: h.id,
      at: Number(h.completedAt),
      title: deckTitle(h.deckId),
      reps: Number(h.totalReps),
      holdSeconds: h.holdSeconds ?? 0,
      cards: Number(h.cardsCompleted),
      calories: Number(h.caloriesBurned),
      durationSeconds: Number(h.durationSeconds),
      exercises: h.repsByExercise.map(([n, r]) => [n, Number(r)]),
    });
  }
  for (const s of local) {
    // Accounts: solo decks and parties are already in the saved history.
    if (!isGuest && s.deckCategory !== "Custom") continue;
    out.push({
      id: s.id,
      at: s.completedAt,
      title: s.deckCategory === "Custom" ? "Custom workout" : deckTitle(`${s.deckCategory}-${s.deckDifficulty}`),
      reps: s.totalReps,
      holdSeconds: s.holdSeconds ?? 0,
      cards: s.cardsDrawn,
      calories: Math.round(s.caloriesBurned ?? 0),
      durationSeconds: s.durationSeconds,
      exercises: s.uniqueExerciseNames.map((n) => [n, 0]),
    });
  }
  return out.sort((a, b) => b.at - a.at);
}
