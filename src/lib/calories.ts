// Shared per-exercise calorie calculator — the single source of truth used
// by both the pre-workout estimate (WorkoutSetupPage) and the live/final
// post-workout total (use-workout.ts's getWorkoutStats, surfaced on
// WorkoutSessionPage + WorkoutSummaryPage). Previously these two screens
// used unrelated formulas (static per-card-count copy vs. a flat
// 3.5 cal/card), which is why the pre-workout estimate never matched what
// the summary screen reported for the same session.
//
// Uses `import type` for MovementCategory so this module has no runtime
// dependency on use-workout.ts — callers there compute the category via
// getMovementCategory() and pass it in, avoiding a circular import.
import type { MovementCategory } from "@/hooks/use-workout";

/** Used whenever the user hasn't completed the onboarding body-metrics step yet. */
export const DEFAULT_WEIGHT_KG = 70;
export const DEFAULT_AGE = 30;
export const DEFAULT_HEIGHT_CM = 170;

/** Midpoint of the WHO "normal" BMI range (18.5–24.9) — the neutral point
 * for the calorie multiplier below. */
const NORMAL_BMI = 22;

/** Roughly how long one rep takes (concentric + eccentric), for converting
 * a rep count into a duration when estimating calories. */
const SECONDS_PER_REP = 3;

/** Upper bound for real elapsed time: even all-out bodyweight work stays
 * under ~14 kcal/min, so a rep-based estimate can't outrun the clock
 * (a 28-second tap-through used to show 50 kcal). */
const MAX_KCAL_PER_MINUTE = 14;

export function capCaloriesByTime(kcal: number, elapsedSeconds: number): number {
  return Math.min(kcal, Math.floor((Math.max(0, elapsedSeconds) / 60) * MAX_KCAL_PER_MINUTE));
}

/**
 * MET (Metabolic Equivalent of Task) per movement category — rough,
 * well-established averages for bodyweight calisthenics performed at
 * moderate-to-vigorous effort (ACSM Compendium of Physical Activities).
 * Legs is highest since most Legs cards in this app are jump/plyometric
 * variants (jump squats, broad jumps, burpees), not just static squats.
 */
const MET_BY_CATEGORY: Record<MovementCategory, number> = {
  Push: 8,
  Pull: 8,
  Dip: 8,
  Core: 5,
  Legs: 9,
};

/**
 * MET is assigned per movement category above, which flattens a real
 * difference within Legs (and, less often, Push/Pull/Core): explosive/
 * plyometric reps — jump squats, broad jumps, lateral bounds, burpees,
 * clapping/plyo push-ups — cost measurably more per rep than a controlled
 * rep of the same category (ACSM's compendium puts plyometric/jump
 * training around 11-12 MET vs ~8 MET for moderate calisthenics, roughly a
 * 1.35x step up). Detected by keyword since these cards span every
 * category and deck rather than being their own MovementCategory.
 */
const EXPLOSIVE_MET_MULTIPLIER = 1.35;
const EXPLOSIVE_KEYWORDS = [
  "jump",
  "explosive",
  "plyo",
  "clapping",
  "burpee",
  "bound",
];

function isExplosiveExercise(exerciseName?: string): boolean {
  if (!exerciseName) return false;
  const lower = exerciseName.toLowerCase();
  return EXPLOSIVE_KEYWORDS.some((kw) => lower.includes(kw));
}

/** Standard kcal/min formula: MET * 3.5 * bodyWeightKg / 200. */
function caloriesPerMinute(met: number, weightKg: number): number {
  return (met * 3.5 * weightKg) / 200;
}

/**
 * Resting metabolic rate softens gradually with age — applies a mild
 * multiplier so older users get a slightly more conservative estimate
 * and younger users a slightly higher one, centered on DEFAULT_AGE.
 * Deliberately subtle (±15% at the slider extremes) since this is a
 * workout calorie estimate, not a clinical BMR calculation.
 */
function ageFactor(age: number): number {
  const delta = age - DEFAULT_AGE;
  return Math.max(0.85, Math.min(1.1, 1 - delta * 0.0025));
}

/** BMI (kg/m²) from weight and height — standard formula. */
export function calculateBMI(weightKg: number, heightCm: number): number {
  const heightM = heightCm / 100;
  if (heightM <= 0) return 0;
  return weightKg / (heightM * heightM);
}

export type BMICategory = "underweight" | "normal" | "overweight" | "obese";

/** WHO BMI band for the onboarding/profile display. */
export function getBMICategory(bmi: number): BMICategory {
  if (bmi < 18.5) return "underweight";
  if (bmi < 25) return "normal";
  if (bmi < 30) return "overweight";
  return "obese";
}

/**
 * Mild multiplier on top of the MET*weight formula: moving bodyweight at a
 * higher BMI takes modestly more effort per rep than the flat formula alone
 * accounts for, and vice versa for a lower BMI. Deliberately subtle (±15% at
 * typical extremes) and centered on the normal-BMI midpoint — same spirit as
 * ageFactor above, not a clinical adjustment.
 */
function bmiFactor(bmi: number): number {
  if (bmi <= 0) return 1;
  const delta = bmi - NORMAL_BMI;
  return Math.max(0.85, Math.min(1.15, 1 + delta * 0.008));
}

export interface CardCalorieInput {
  movementCategory: MovementCategory;
  /** Rep count, for rep-based cards. Ignored when holdSeconds is set. */
  reps?: number;
  /** Hold duration in seconds, for isometric cards. Takes priority over reps. */
  holdSeconds?: number;
  /** Doubles the estimated duration — the exercise is performed per side/leg. */
  eachLeg?: boolean;
  eachSide?: boolean;
  weightKg?: number;
  age?: number;
  heightCm?: number;
  /** Used to detect explosive/plyometric variants for the MET bump above —
   * optional because Ace/King modifier cards don't carry their own name. */
  exerciseName?: string;
}

export type BodyMetrics = Pick<CardCalorieInput, "weightKg" | "age" | "heightCm">;

/** kcal/min at a given effort for this person (defaults when not filled in). */
function personalCaloriesPerMinute(met: number, body: BodyMetrics): number {
  const weight = body.weightKg ?? DEFAULT_WEIGHT_KG;
  const bmi = calculateBMI(weight, body.heightCm ?? DEFAULT_HEIGHT_CM);
  return (
    caloriesPerMinute(met, weight) *
    ageFactor(body.age ?? DEFAULT_AGE) *
    bmiFactor(bmi)
  );
}

/** How long a card is actually worked on. */
function cardWorkSeconds(card: CardCalorieInput): number {
  if (card.holdSeconds && card.holdSeconds > 0) return card.holdSeconds;
  return (card.reps ?? 10) * (card.eachLeg || card.eachSide ? 2 : 1) * SECONDS_PER_REP;
}

/** Estimated calories burned while working on a single card. */
export function estimateCardCalories(card: CardCalorieInput): number {
  const baseMet = MET_BY_CATEGORY[card.movementCategory] ?? 6;
  const met = isExplosiveExercise(card.exerciseName)
    ? baseMet * EXPLOSIVE_MET_MULTIPLIER
    : baseMet;
  return (personalCaloriesPerMinute(met, card) / 60) * cardWorkSeconds(card);
}

/** Standing, walking and breathing hard between cards. */
const RECOVERY_MET = 3;
/** Recovery counted per card; a longer break (phone call) adds nothing. */
export const RECOVERY_SECONDS_PER_CARD = 45;

export function recoveryCalories(seconds: number, body: BodyMetrics): number {
  return (personalCaloriesPerMinute(RECOVERY_MET, body) / 60) * seconds;
}

/** Calories of a whole workout: the work on every card plus the recovery
 * between them, never more than the real time allows. */
export function estimateWorkoutCalories(
  cards: CardCalorieInput[],
  elapsedSeconds: number,
  body: BodyMetrics,
): number {
  let work = 0;
  let workSeconds = 0;
  for (const card of cards) {
    work += estimateCardCalories({ ...card, ...body });
    workSeconds += cardWorkSeconds(card);
  }
  const recovery = Math.min(
    Math.max(0, elapsedSeconds - workSeconds),
    cards.length * RECOVERY_SECONDS_PER_CARD,
  );
  return capCaloriesByTime(
    Math.round(work + recoveryCalories(recovery, body)),
    elapsedSeconds,
  );
}
