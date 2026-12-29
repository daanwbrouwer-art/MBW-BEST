import { CardCount } from "@/backend";
import {
  UPPER_BODY_BEGINNER_ASSETS,
  resolveExerciseIllustration,
} from "@/data/exerciseAssets";
import { isDeckComingSoon, isExerciseHidden } from "@/data/hiddenExercises";
import { useOnboarding } from "@/hooks/use-onboarding";
import {
  RECOVERY_SECONDS_PER_CARD,
  estimateCardCalories,
  estimateWorkoutCalories,
  recoveryCalories,
} from "@/lib/calories";
import { randomHoldSeconds } from "@/lib/holdTime";
import { composeSession } from "@/lib/sessionComposer";
import { loadDeckHistory, recentWeights, recordDeal } from "@/lib/sessionHistory";
import type { LocalCard, LocalSessionCard } from "@/store/workout";
import { useWorkoutStore } from "@/store/workout";
import type { EquipmentProfile } from "@/types/user";
import type {
  DeckCategory,
  DeckDifficulty,
  JokerChallenge,
} from "@/types/workout";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { toast } from "sonner";

// ─── Card Deck Builder ────────────────────────────────────────────────────────

function randChallenge(): JokerChallenge {
  return "DeadHang30" as JokerChallenge;
}
function randSingleLegWallSitHold(): number {
  return Math.floor(Math.random() * 46) + 15;
}

type SuitKey = "Hearts" | "Spades" | "Clubs" | "Diamonds";
export type WorkoutGender = "male" | "female";

const RANKS = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "Ace",
  "King",
  "Queen",
];

// Each suit maps to 4 exercises (one per suit) with male/female variants.
// The exercise at index 0 is assigned to Hearts, 1→Spades, 2→Clubs, 3→Diamonds.
// male/female may be a simple 4-tuple (string[]), an empty array (cleared deck),
// or a rich DeckExerciseConfig (per-card mapping). Empty arrays are valid for
// cleared decks (e.g. male Upper Body).
interface DeckExerciseSet {
  male: string[] | DeckExerciseConfig;
  female: string[] | DeckExerciseConfig;
}

// --- Rich per-card exercise config (used for LB Beginner and future decks) ---

export interface SuitExerciseEntry {
  exerciseName: string;
  /** Omitted (with illustrationComingSoon: true) when no dedicated or
   * accurate photo exists yet for this exercise. */
  imagePath?: string;
  eachLeg?: boolean;
  eachSide?: boolean;
  holdSeconds?: number;
  isIsometric?: boolean;
  reps?: number;
  specialInstruction?: string;
  /** If set, this card only appears as-is when the user owns this equipment. */
  requiresEquipment?: keyof EquipmentProfile;
  /** Bodyweight-friendly stand-in used when requiresEquipment isn't met. */
  substitute?: {
    exerciseName: string;
    imagePath: string;
    specialInstruction?: string;
  };
  /** True when this exercise has no accurate illustration yet — rendering
   * shows an "Illustration coming soon" placeholder instead of a photo
   * (rather than a misleading reused/approximate image). */
  illustrationComingSoon?: boolean;
}

export interface SuitConfig2 {
  cardMap: Record<number, SuitExerciseEntry>;
  queen: SuitExerciseEntry;
  defaultImagePath: string;
}

export interface JokerComboStep {
  reps: number;
  exerciseName: string;
  eachLeg?: boolean;
  /** Explicit photo for this combo step — takes priority over the
   * keyword-based resolveExerciseIllustration() fallback so the Joker's
   * mini-illustration grid shows the same dedicated per-tier photo as the
   * exercise's real card elsewhere in the deck. */
  imagePath?: string;
}

export interface DeckExerciseConfig {
  suits: Record<string, SuitConfig2>;
  joker?: {
    exerciseName: string;
    imagePath: string;
    comboList: JokerComboStep[];
  };
  jokerCount?: number;
  /** Optional dedicated illustration for Ace (×2 previous) modifier cards. */
  aceImagePath?: string;
  /** Optional dedicated illustration for King (÷2 previous) modifier cards. */
  kingImagePath?: string;
}

/** Returns true when the entry contains a rich DeckExerciseConfig (not a simple 4-tuple).
 *  Checks both male and female — a cleared male (empty array) with a rich female
 *  still counts as a rich config deck. */
function isRichConfig(
  entry: DeckExerciseSet | Record<string, DeckExerciseConfig>,
): entry is Record<string, DeckExerciseConfig> {
  const m = (entry as Record<string, DeckExerciseConfig | string[]>).male;
  const f = (entry as Record<string, DeckExerciseConfig | string[]>).female;
  const isRich = (v: unknown): boolean =>
    !!v && typeof v === "object" && !Array.isArray(v);
  return isRich(m) || isRich(f);
}

// 12-deck exercise data: category → difficulty → exercise set
// Simple decks use DeckExerciseSet; rich decks use { male: DeckExerciseConfig, female: DeckExerciseConfig }.
const DECK_EXERCISES: Record<
  DeckCategory,
  Record<DeckDifficulty, DeckExerciseSet | Record<string, DeckExerciseConfig>>
> = {
  UpperBody: {
    Beginner: {
      male: {
        // Rebuilt 2026-12-22 from beginner-deck-exercises.pdf: easier versions first,
        // 2 push suits and 2 pull/upper-back suits (at least one pull per push).
        suits: {
          // Spades — Push, easiest first (Wall / Incline / Close-grip Incline / Floor; Queen=Negative)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Wall Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wall_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on the wall at shoulder height. Step further back to make it harder."
              },
              3: {
                exerciseName: "Wall Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wall_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on the wall at shoulder height. Step further back to make it harder."
              },
              4: {
                exerciseName: "Wall Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wall_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on the wall at shoulder height. Step further back to make it harder."
              },
              5: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_inclined_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              6: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_inclined_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              7: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_inclined_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              8: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_inclined_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              9: {
                exerciseName: "Close-grip Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_close_grip_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands shoulder-width on a raised surface, elbows close to the ribs."
              },
              10: {
                exerciseName: "Close-grip Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_close_grip_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands shoulder-width on a raised surface, elbows close to the ribs."
              },
              11: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false
              },
              12: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false
              }
            },
            queen: {
              exerciseName: "Push-up Negative",
              imagePath: "/assets/exercises/decks/male_ub_beg_negative_push_up.webp",
              reps: 5,
              specialInstruction: "Push-up Negative - 5 reps, lower slowly over 3-5 seconds, come back up on the knees"
            },
            defaultImagePath: UPPER_BODY_BEGINNER_ASSETS.normalPushUp
          },
          // Hearts — Shoulders (Wall Tap / Downward Dog / Incline Tap / Elevated Pike; Queen=Wall Slides)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Wall Shoulder Tap",
                imagePath: "/assets/exercises/decks/male_ub_beg_wall_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "In a wall push-up position, tap the opposite shoulder. Keep the hips still."
              },
              3: {
                exerciseName: "Wall Shoulder Tap",
                imagePath: "/assets/exercises/decks/male_ub_beg_wall_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "In a wall push-up position, tap the opposite shoulder. Keep the hips still."
              },
              4: {
                exerciseName: "Wall Shoulder Tap",
                imagePath: "/assets/exercises/decks/male_ub_beg_wall_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "In a wall push-up position, tap the opposite shoulder. Keep the hips still."
              },
              5: {
                exerciseName: "Downward Dog Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_downward_dog_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "Hips high, push the floor away. Knees may bend."
              },
              6: {
                exerciseName: "Downward Dog Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_downward_dog_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "Hips high, push the floor away. Knees may bend."
              },
              7: {
                exerciseName: "Downward Dog Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_downward_dog_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Hips high, push the floor away. Knees may bend."
              },
              8: {
                exerciseName: "Incline Shoulder Tap",
                imagePath: "/assets/exercises/decks/male_ub_beg_incline_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "Hands on a table or bench. Wider feet make it easier."
              },
              9: {
                exerciseName: "Incline Shoulder Tap",
                imagePath: "/assets/exercises/decks/male_ub_beg_incline_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "Hands on a table or bench. Wider feet make it easier."
              },
              10: {
                exerciseName: "Incline Shoulder Tap",
                imagePath: "/assets/exercises/decks/male_ub_beg_incline_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "Hands on a table or bench. Wider feet make it easier."
              },
              11: {
                exerciseName: "Elevated Pike Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_elevated_pike_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Hands on a step or bench, hips high, weight over the hands."
              },
              12: {
                exerciseName: "Elevated Pike Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_elevated_pike_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Hands on a step or bench, hips high, weight over the hands."
              }
            },
            queen: {
              exerciseName: "Wall Slides",
              imagePath: "/assets/exercises/decks/male_ub_beg_wall_slides.webp",
              reps: 8,
              specialInstruction: "Wall Slides - 8 reps, back and arms against the wall, W to V"
            },
            defaultImagePath: UPPER_BODY_BEGINNER_ASSETS.pikeHold
          },
          // Diamonds — Pull (Doorframe / Incline / Superman / Table Row; Queen=Row Hold)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Doorframe Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_doorframe_row.webp",
                eachLeg: false,
                specialInstruction: "One hand on the door frame at chest height. Feet closer to the frame makes it harder."
              },
              3: {
                exerciseName: "Doorframe Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_doorframe_row.webp",
                eachLeg: false,
                specialInstruction: "One hand on the door frame at chest height. Feet closer to the frame makes it harder."
              },
              4: {
                exerciseName: "Doorframe Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_doorframe_row.webp",
                eachLeg: false,
                specialInstruction: "One hand on the door frame at chest height. Feet closer to the frame makes it harder."
              },
              5: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Towel around door handles, band or rings. Stand more upright to make it easier."
              },
              6: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Towel around door handles, band or rings. Stand more upright to make it easier."
              },
              7: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Towel around door handles, band or rings. Stand more upright to make it easier."
              },
              8: {
                exerciseName: "Superman Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_row.webp",
                eachLeg: false,
                specialInstruction: "Face down, pull the elbows to the hips as if pulling a bar."
              },
              9: {
                exerciseName: "Superman Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_row.webp",
                eachLeg: false,
                specialInstruction: "Face down, pull the elbows to the hips as if pulling a bar."
              },
              10: {
                exerciseName: "Superman Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_row.webp",
                eachLeg: false,
                specialInstruction: "Face down, pull the elbows to the hips as if pulling a bar."
              },
              11: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Under a sturdy table, knees bent. Test the table first."
              },
              12: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Under a sturdy table, knees bent. Test the table first."
              }
            },
            queen: {
              exerciseName: "Row Hold",
              imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
              isIsometric: true,
              reps: 5,
              specialInstruction: "Row Hold - 5 reps with 2-second pause at top each rep"
            },
            defaultImagePath: UPPER_BODY_BEGINNER_ASSETS.invertedRow
          },
          // Clubs — Upper back (Lying Shoulder Raise / Snow Angel / Towel Pull-apart / Superman Hold; Queen=Bench Dip)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Lying Shoulder Raise",
                imagePath: "/assets/exercises/decks/male_ub_beg_prone_ytw.webp",
                eachLeg: false,
                specialInstruction: "Face down, lift the arms a few centimetres into a Y, then a T, then a W. One letter = one rep."
              },
              3: {
                exerciseName: "Lying Shoulder Raise",
                imagePath: "/assets/exercises/decks/male_ub_beg_prone_ytw.webp",
                eachLeg: false,
                specialInstruction: "Face down, lift the arms a few centimetres into a Y, then a T, then a W. One letter = one rep."
              },
              4: {
                exerciseName: "Lying Shoulder Raise",
                imagePath: "/assets/exercises/decks/male_ub_beg_prone_ytw.webp",
                eachLeg: false,
                specialInstruction: "Face down, lift the arms a few centimetres into a Y, then a T, then a W. One letter = one rep."
              },
              5: {
                exerciseName: "Reverse Snow Angel",
                imagePath: "/assets/exercises/decks/male_ub_beg_reverse_snow_angel.webp",
                eachLeg: false,
                specialInstruction: "Face down, sweep the arms from the hips to overhead without touching the floor."
              },
              6: {
                exerciseName: "Reverse Snow Angel",
                imagePath: "/assets/exercises/decks/male_ub_beg_reverse_snow_angel.webp",
                eachLeg: false,
                specialInstruction: "Face down, sweep the arms from the hips to overhead without touching the floor."
              },
              7: {
                exerciseName: "Reverse Snow Angel",
                imagePath: "/assets/exercises/decks/male_ub_beg_reverse_snow_angel.webp",
                eachLeg: false,
                specialInstruction: "Face down, sweep the arms from the hips to overhead without touching the floor."
              },
              8: {
                exerciseName: "Towel Pull-apart",
                imagePath: "/assets/exercises/decks/male_ub_beg_towel_pull_apart.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 10,
                specialInstruction: "Straight arms, pull the towel apart as hard as you can and squeeze the shoulder blades."
              },
              9: {
                exerciseName: "Towel Pull-apart",
                imagePath: "/assets/exercises/decks/male_ub_beg_towel_pull_apart.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "Straight arms, pull the towel apart as hard as you can and squeeze the shoulder blades."
              },
              10: {
                exerciseName: "Towel Pull-apart",
                imagePath: "/assets/exercises/decks/male_ub_beg_towel_pull_apart.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Straight arms, pull the towel apart as hard as you can and squeeze the shoulder blades."
              },
              11: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20
              },
              12: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20
              }
            },
            queen: {
              exerciseName: "Bench Dip",
              imagePath: "/assets/exercises/decks/male_ub_beg_negative_bench_dip.webp",
              reps: 6,
              specialInstruction: "Bench Dip - 6 slow reps, hands on a sturdy chair or bench"
            },
            defaultImagePath: UPPER_BODY_BEGINNER_ASSETS.negativeBenchDip
          },
        },
        joker: {
          exerciseName: "Joker",
          imagePath: "/assets/exercises/decks/male_ub_beg_combo_finisher_beginner.webp",
          comboList: [
            {
              reps: 5,
              exerciseName: "Wall Push-up",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_beg_wall_push_up.webp"
            },
            {
              reps: 5,
              exerciseName: "Doorframe Row",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_beg_doorframe_row.webp"
            },
            {
              reps: 5,
              exerciseName: "Lying Shoulder Raise",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_beg_prone_ytw.webp"
            },
            {
              reps: 5,
              exerciseName: "Incline Shoulder Tap",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_beg_incline_shoulder_tap.webp"
            }
          ]
        },
        jokerCount: 1,
        aceImagePath: UPPER_BODY_BEGINNER_ASSETS.aceDouble,
        kingImagePath: UPPER_BODY_BEGINNER_ASSETS.kingHalf,
      } as DeckExerciseConfig,
      // Female Upper Body Beginner deck: rebuilt 2026-12-22 to match the men's
      // PDF rework. Easier versions first, 2 push suits and 2 pull/upper-back suits.
      female: {
        suits: {
          // Spades — Push, easiest first (Wall / Incline / Close-grip Incline / Floor; Queen=Negative)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Wall Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_wall_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on the wall at shoulder height. Step further back to make it harder."
              },
              3: {
                exerciseName: "Wall Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_wall_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on the wall at shoulder height. Step further back to make it harder."
              },
              4: {
                exerciseName: "Wall Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_wall_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on the wall at shoulder height. Step further back to make it harder."
              },
              5: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              6: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              7: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              8: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on a sturdy table, bench or chair against the wall."
              },
              9: {
                exerciseName: "Close-grip Incline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_close_grip_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands shoulder-width on a raised surface, elbows close to the ribs."
              },
              10: {
                exerciseName: "Close-grip Incline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_close_grip_incline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands shoulder-width on a raised surface, elbows close to the ribs."
              },
              11: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
                eachLeg: false,
                specialInstruction: "On the knees is fine. Body straight from head to knees."
              },
              12: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
                eachLeg: false,
                specialInstruction: "On the knees is fine. Body straight from head to knees."
              }
            },
            queen: {
              exerciseName: "Push-up Negative",
              imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
              reps: 5,
              specialInstruction: "Push-up Negative - 5 reps, lower slowly over 3-5 seconds, come back up on the knees"
            },
            defaultImagePath: "/assets/exercises/decks/female_ub_beg_wall_push_up.webp"
          },
          // Hearts — Shoulders (Wall Tap / Downward Dog / Incline Tap / Elevated Pike; Queen=Wall Slides)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Wall Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_ub_beg_wall_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "In a wall push-up position, tap the opposite shoulder. Keep the hips still."
              },
              3: {
                exerciseName: "Wall Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_ub_beg_wall_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "In a wall push-up position, tap the opposite shoulder. Keep the hips still."
              },
              4: {
                exerciseName: "Wall Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_ub_beg_wall_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "In a wall push-up position, tap the opposite shoulder. Keep the hips still."
              },
              5: {
                exerciseName: "Downward Dog Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_downward_dog_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "Hips high, push the floor away. Knees may bend."
              },
              6: {
                exerciseName: "Downward Dog Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_downward_dog_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "Hips high, push the floor away. Knees may bend."
              },
              7: {
                exerciseName: "Downward Dog Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_downward_dog_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Hips high, push the floor away. Knees may bend."
              },
              8: {
                exerciseName: "Incline Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "Hands on a table or bench. Wider feet make it easier."
              },
              9: {
                exerciseName: "Incline Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "Hands on a table or bench. Wider feet make it easier."
              },
              10: {
                exerciseName: "Incline Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_shoulder_tap.webp",
                eachLeg: false,
                specialInstruction: "Hands on a table or bench. Wider feet make it easier."
              },
              11: {
                exerciseName: "Elevated Pike Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_elevated_pike_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Hands on a step or bench, hips high, weight over the hands."
              },
              12: {
                exerciseName: "Elevated Pike Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_elevated_pike_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Hands on a step or bench, hips high, weight over the hands."
              }
            },
            queen: {
              exerciseName: "Wall Slides",
              imagePath: "/assets/exercises/decks/female_ub_beg_wall_slides.webp",
              reps: 8,
              specialInstruction: "Wall Slides - 8 reps, back and arms against the wall, W to V"
            },
            defaultImagePath: "/assets/exercises/decks/female_ub_beg_elevated_pike_hold.webp"
          },
          // Diamonds — Pull (Doorframe / Incline / Superman / Table Row; Queen=Row Hold)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Doorframe Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_doorframe_row.webp",
                eachLeg: false,
                specialInstruction: "One hand on the door frame at chest height. Feet closer to the frame makes it harder."
              },
              3: {
                exerciseName: "Doorframe Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_doorframe_row.webp",
                eachLeg: false,
                specialInstruction: "One hand on the door frame at chest height. Feet closer to the frame makes it harder."
              },
              4: {
                exerciseName: "Doorframe Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_doorframe_row.webp",
                eachLeg: false,
                specialInstruction: "One hand on the door frame at chest height. Feet closer to the frame makes it harder."
              },
              5: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                eachLeg: false,
                specialInstruction: "Towel around door handles, band or rings. Stand more upright to make it easier."
              },
              6: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                eachLeg: false,
                specialInstruction: "Towel around door handles, band or rings. Stand more upright to make it easier."
              },
              7: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                eachLeg: false,
                specialInstruction: "Towel around door handles, band or rings. Stand more upright to make it easier."
              },
              8: {
                exerciseName: "Superman Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_superman_row.webp",
                eachLeg: false,
                specialInstruction: "Face down, pull the elbows to the hips as if pulling a bar."
              },
              9: {
                exerciseName: "Superman Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_superman_row.webp",
                eachLeg: false,
                specialInstruction: "Face down, pull the elbows to the hips as if pulling a bar."
              },
              10: {
                exerciseName: "Superman Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_superman_row.webp",
                eachLeg: false,
                specialInstruction: "Face down, pull the elbows to the hips as if pulling a bar."
              },
              11: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                eachLeg: false,
                specialInstruction: "Under a sturdy table, knees bent. Test the table first."
              },
              12: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                eachLeg: false,
                specialInstruction: "Under a sturdy table, knees bent. Test the table first."
              }
            },
            queen: {
              exerciseName: "Row Hold",
              imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
              isIsometric: true,
              reps: 5,
              specialInstruction: "Row Hold - 5 reps with 2-second pause at top each rep"
            },
            defaultImagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp"
          },
          // Clubs — Upper back (Lying Shoulder Raise / Snow Angel / Towel Pull-apart / Superman Hold; Queen=Bench Dip)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Lying Shoulder Raise",
                imagePath: "/assets/exercises/decks/female_ub_beg_prone_ytw.webp",
                eachLeg: false,
                specialInstruction: "Face down, lift the arms a few centimetres into a Y, then a T, then a W. One letter = one rep."
              },
              3: {
                exerciseName: "Lying Shoulder Raise",
                imagePath: "/assets/exercises/decks/female_ub_beg_prone_ytw.webp",
                eachLeg: false,
                specialInstruction: "Face down, lift the arms a few centimetres into a Y, then a T, then a W. One letter = one rep."
              },
              4: {
                exerciseName: "Lying Shoulder Raise",
                imagePath: "/assets/exercises/decks/female_ub_beg_prone_ytw.webp",
                eachLeg: false,
                specialInstruction: "Face down, lift the arms a few centimetres into a Y, then a T, then a W. One letter = one rep."
              },
              5: {
                exerciseName: "Reverse Snow Angel",
                imagePath: "/assets/exercises/decks/female_ub_beg_reverse_snow_angel.webp",
                eachLeg: false,
                specialInstruction: "Face down, sweep the arms from the hips to overhead without touching the floor."
              },
              6: {
                exerciseName: "Reverse Snow Angel",
                imagePath: "/assets/exercises/decks/female_ub_beg_reverse_snow_angel.webp",
                eachLeg: false,
                specialInstruction: "Face down, sweep the arms from the hips to overhead without touching the floor."
              },
              7: {
                exerciseName: "Reverse Snow Angel",
                imagePath: "/assets/exercises/decks/female_ub_beg_reverse_snow_angel.webp",
                eachLeg: false,
                specialInstruction: "Face down, sweep the arms from the hips to overhead without touching the floor."
              },
              8: {
                exerciseName: "Towel Pull-apart",
                imagePath: "/assets/exercises/decks/female_ub_beg_towel_pull_apart.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 10,
                specialInstruction: "Straight arms, pull the towel apart as hard as you can and squeeze the shoulder blades."
              },
              9: {
                exerciseName: "Towel Pull-apart",
                imagePath: "/assets/exercises/decks/female_ub_beg_towel_pull_apart.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "Straight arms, pull the towel apart as hard as you can and squeeze the shoulder blades."
              },
              10: {
                exerciseName: "Towel Pull-apart",
                imagePath: "/assets/exercises/decks/female_ub_beg_towel_pull_apart.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "Straight arms, pull the towel apart as hard as you can and squeeze the shoulder blades."
              },
              11: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_zdh16zdh16zdh16z.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20
              },
              12: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_zdh16zdh16zdh16z.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20
              }
            },
            queen: {
              exerciseName: "Bench Dip",
              imagePath: "/assets/exercises/decks/female_ub_beg_img_5k0yph5k0yph5k0y.webp",
              reps: 6,
              specialInstruction: "Bench Dip - 6 slow reps, hands on a sturdy chair or bench"
            },
            defaultImagePath: "/assets/exercises/decks/female_ub_beg_img_5k0yph5k0yph5k0y.webp"
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            {
              reps: 5,
              exerciseName: "Wall Push-up",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/female_ub_beg_wall_push_up.webp"
            },
            {
              reps: 5,
              exerciseName: "Doorframe Row",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/female_ub_beg_doorframe_row.webp"
            },
            {
              reps: 5,
              exerciseName: "Lying Shoulder Raise",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/female_ub_beg_prone_ytw.webp"
            },
            {
              reps: 5,
              exerciseName: "Incline Shoulder Tap",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/female_ub_beg_incline_shoulder_tap.webp"
            }
          ]
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Advanced: {
      // Male Upper Body Advanced deck — mirrors the female Advanced config's shape.
      // Identity: name 'Upper Body — Advanced (Men)', subtitle 'Chin-ups, dips
      // and shoulder strength — earn every rep', equipment 'Pull-up bar + parallel bars'.
      male: {
        suits: {
          // Spades — Advanced Push-ups
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a bench or step",
              },
              7: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a bench or step",
              },
              8: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a bench or step",
              },
              9: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a bench or step",
              },
              10: {
                exerciseName: "Diamond Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_diamond_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands form a diamond under your chest",
              },
              11: {
                exerciseName: "Diamond Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_diamond_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands form a diamond under your chest",
              },
              12: {
                exerciseName: "Diamond Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_diamond_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands form a diamond under your chest",
              },
            },
            queen: {
              exerciseName: "Normal Push-up",
              imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
              reps: 12,
              specialInstruction: "12 clean reps, 3 sec down, chest just above the floor",
            },
            defaultImagePath:
              "/assets/exercises/male_ub_beg_normal_push_up.webp",
          },
          // Hearts — Push-up variations + Pike. Tester feedback: too many
          // pikes and too few normal push-ups, so pike only on 10–12.
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_tricep_push_up.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_tricep_push_up.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_tricep_push_up.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_tricep_push_up.webp",
                eachLeg: false,
              },
              // Decline pike was too hard for Advanced (tester feedback).
              10: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hips high, lower your head between your hands",
              },
              11: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hips high, lower your head between your hands",
              },
              12: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hips high, lower your head between your hands",
              },
            },
            queen: {
              exerciseName: "Wall Handstand Hold",
              imagePath: "/assets/exercises/decks/male_ub_adv_handstand_hold_stena.webp",
              isIsometric: true,
              holdSeconds: 20,
              specialInstruction:
                "Kick to the wall, arms locked",
            },
            defaultImagePath: "/assets/exercises/male_ub_beg_pike_push_up.webp",
          },
          // Diamonds — Row + Pull-up Progression (rows so the back isn't only pull-ups)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              3: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              4: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              5: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              6: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Overhand grip, full dead hang between reps",
              },
              7: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Overhand grip, full dead hang between reps",
              },
              8: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Overhand grip, full dead hang between reps",
              },
              9: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Overhand grip, full dead hang between reps",
              },
              // Pull-up with Pause moved to Pro. Chin-up until the Close Grip
              // Pull-up picture exists (hidden for men, it became a Row).
              10: {
                exerciseName: "Chin-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, chin over the bar",
              },
              11: {
                exerciseName: "Chin-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, chin over the bar",
              },
              12: {
                exerciseName: "Chin-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, chin over the bar",
              },
            },
            queen: {
              exerciseName: "Commando Pull-up",
              imagePath: "/assets/exercises/decks/male_ub_adv_commando_pull_up.webp",
              eachSide: true,
              reps: 5,
              specialInstruction:
                "5 each side, one hand pronated + one supinated, alternate ear past bar.",
            },
            defaultImagePath:
              "/assets/exercises/male_ub_adv_normal_pull_up.webp",
          },
          // Clubs — Dip Progression
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              3: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              4: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              5: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              6: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              7: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              8: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              9: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Lower until your elbows are at 90 degrees",
              },
              10: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction:
                  "Slight forward lean, shoulders below elbows",
              },
              11: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction:
                  "Slight forward lean, shoulders below elbows",
              },
              12: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction:
                  "Slight forward lean, shoulders below elbows",
              },
            },
            queen: {
              exerciseName: "Parallel Bar Dip",
              imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
              reps: 12,
              specialInstruction: "Full depth, full lockout at top",
            },
            defaultImagePath: "/assets/exercises/male_ub_adv_deep_dip.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/decks/male_ub_adv_joker_combo_finisher_advanced.webp",
          comboList: [
            {
              reps: 6,
              exerciseName: "Decline Push-up",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_adv_decline_push_up.webp",
            },
            {
              reps: 6,
              exerciseName: "Pike Push-up",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
            },
            {
              reps: 6,
              exerciseName: "Pull-up",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
            },
            {
              reps: 6,
              exerciseName: "Parallel Bar Dip",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
            },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
      // Female Upper Body Advanced deck — mirrors the Beginner female config's shape.
      // Identity: name 'Upper Body — Advanced (Women)', subtitle 'Chin-ups, dips
      // and shoulder strength — earn every rep', equipment 'Pull-up bar + parallel bars'.
      female: {
        suits: {
          // Spades — Advanced Push-ups
          // Trainer report: 10-12 fell back to Normal Push-up (Diamond is hidden).
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Normal Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec pause at the bottom",
              },
              11: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec pause at the bottom",
              },
              12: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec pause at the bottom",
              },
            },
            queen: {
              exerciseName: "Normal Push-up",
              imagePath: "/assets/exercises/decks/female_ub_beg_img_3pfyp53pfyp53pfy.webp",
              reps: 12,
              specialInstruction: "12 clean reps, 3 sec down, chest just above the floor",
            },
            defaultImagePath: "/assets/exercises/normal push up.webp",
          },
          // Hearts — Pike / Vertical Push
          // Tester feedback: too many pikes, too few push-ups.
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_1s7vdi1s7vdi1s7v.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_1s7vdi1s7vdi1s7v.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_1s7vdi1s7vdi1s7v.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_1s7vdi1s7vdi1s7v.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
              11: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
              12: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
            },
            queen: {
              exerciseName: "Wall Handstand Hold",
              imagePath: "/assets/exercises/decks/female_ub_adv_wall_handstand_hold.webp",
              isIsometric: true,
              holdSeconds: 20,
              specialInstruction:
                "Kick to the wall, arms locked",
            },
            defaultImagePath: "/assets/exercises/pike push up.webp",
          },
          // Diamonds — Chin-up Progression
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_pull_with_pause.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, full dead hang between reps",
              },
              3: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_pull_with_pause.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, full dead hang between reps",
              },
              4: {
                exerciseName: "Close Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, hands nearly touching at bar centre",
              },
              5: {
                exerciseName: "Close Grip Chin-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_close_grip_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, hands nearly touching at bar centre",
              },
              6: {
                exerciseName: "Negative Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_negative_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, jump to the top, lower slowly (3-5 sec)",
              },
              7: {
                exerciseName: "Negative Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_negative_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, jump to the top, lower slowly (3-5 sec)",
              },
              8: {
                exerciseName: "Chin-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, full dead hang between reps",
              },
              9: {
                exerciseName: "Chin-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, full dead hang between reps",
              },
              10: {
                exerciseName: "Assisted Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_assisted_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, use a resistance band",
                requiresEquipment: "resistanceBandLong",
                substitute: {
                  exerciseName: "Incline Row",
                  imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                  specialInstruction: "Body straight, pull your chest to the bar",
                },
              },
              11: {
                exerciseName: "Assisted Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_assisted_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, use a resistance band",
                requiresEquipment: "resistanceBandLong",
                substitute: {
                  exerciseName: "Incline Row",
                  imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                  specialInstruction: "Body straight, pull your chest to the bar",
                },
              },
              12: {
                exerciseName: "Assisted Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_assisted_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, use a resistance band",
                requiresEquipment: "resistanceBandLong",
                substitute: {
                  exerciseName: "Incline Row",
                  imagePath: "/assets/exercises/decks/female_ub_beg_incline_row.webp",
                  specialInstruction: "Body straight, pull your chest to the bar",
                },
              },
            },
            queen: {
              exerciseName: "Commando Pull-up",
              imagePath: "/assets/exercises/decks/female_ub_adv_commando_pull_up.webp",
              eachSide: true,
              reps: 5,
              specialInstruction:
                "5 each side, one hand pronated + one supinated, alternate ear past bar.",
            },
            defaultImagePath: "/assets/exercises/chinup_pullup.webp",
          },
          // Clubs — Dip Progression
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Bench Dip Straight-leg",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_bmef7tbmef7tbmef.webp",
                eachLeg: false,
                specialInstruction: "Legs fully extended on the floor",
              },
              3: {
                exerciseName: "Bench Dip Straight-leg",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_bmef7tbmef7tbmef.webp",
                eachLeg: false,
                specialInstruction: "Legs fully extended on the floor",
              },
              4: {
                exerciseName: "Bench Dip Straight-leg",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_bmef7tbmef7tbmef.webp",
                eachLeg: false,
                specialInstruction: "Legs fully extended on the floor",
              },
              5: {
                exerciseName: "Bench Dip Straight-leg",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_bmef7tbmef7tbmef.webp",
                eachLeg: false,
                specialInstruction: "Legs fully extended on the floor",
              },
              6: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_tricep_dip_parallel_bar.webp",
                eachLeg: false,
                specialInstruction: "Upright torso, 90 degree depth",
              },
              7: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_tricep_dip_parallel_bar.webp",
                eachLeg: false,
                specialInstruction: "Upright torso, 90 degree depth",
              },
              8: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_tricep_dip_parallel_bar.webp",
                eachLeg: false,
                specialInstruction: "Upright torso, 90 degree depth",
              },
              9: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_tricep_dip_parallel_bar.webp",
                eachLeg: false,
                specialInstruction: "Upright torso, 90 degree depth",
              },
              10: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
                eachLeg: false,
                specialInstruction:
                  "Slight forward lean, shoulders below elbows",
              },
              11: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
                eachLeg: false,
                specialInstruction:
                  "Slight forward lean, shoulders below elbows",
              },
              12: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
                eachLeg: false,
                specialInstruction:
                  "Slight forward lean, shoulders below elbows",
              },
            },
            queen: {
              exerciseName: "Parallel Bar Dip",
              imagePath: "/assets/exercises/decks/female_ub_adv_tricep_dip_parallel_bar.webp",
              reps: 12,
              specialInstruction: "Full depth, full lockout at top",
            },
            defaultImagePath: "/assets/exercises/dips.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 6, exerciseName: "Decline Push-up", imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp", eachLeg: false },
            { reps: 6, exerciseName: "Elevated Pike Push-up", imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp", eachLeg: false },
            { reps: 6, exerciseName: "Chin-up", imagePath: "/assets/exercises/decks/female_ub_adv_chin_up.webp", eachLeg: false },
            { reps: 6, exerciseName: "Parallel Bar Dip", imagePath: "/assets/exercises/decks/female_ub_adv_tricep_dip_parallel_bar.webp", eachLeg: false },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Pro: {
      // Male Upper Body Pro deck — elite skill work.
      // Identity: name 'Upper Body — Pro (Men)', subtitle 'Archer push-ups,
      // pull-ups and elite skill work', equipment 'Pull-up bar + parallel bars'.
      male: {
        suits: {
          // Spades — Archer / Typewriter Push-up family
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              3: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              4: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              5: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              6: {
                exerciseName: "One-arm Push-up Deep",
                imagePath: "/assets/exercises/decks/male_ub_pro_one_arm_push_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Lower chest all the way to floor on the working arm",
              },
              7: {
                exerciseName: "One-arm Push-up Deep",
                imagePath: "/assets/exercises/decks/male_ub_pro_one_arm_push_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Lower chest all the way to floor on the working arm",
              },
              8: {
                exerciseName: "One-arm Push-up Deep",
                imagePath: "/assets/exercises/decks/male_ub_pro_one_arm_push_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Lower chest all the way to floor on the working arm",
              },
              9: {
                exerciseName: "One-arm Push-up Deep",
                imagePath: "/assets/exercises/decks/male_ub_pro_one_arm_push_up.webp",
                eachLeg: false,
                specialInstruction:
                  "Lower chest all the way to floor on the working arm",
              },
              10: {
                exerciseName: "Diamond Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_diamond_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands form a diamond under your chest",
              },
              11: {
                exerciseName: "Diamond Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_diamond_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands form a diamond under your chest",
              },
              12: {
                exerciseName: "Diamond Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_diamond_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands form a diamond under your chest",
              },
            },
            queen: {
              exerciseName: "One-arm Push-up Negative",
              imagePath: "/assets/exercises/decks/male_ub_pro_one_arm_push_up.webp",
              eachSide: true,
              reps: 5,
              specialInstruction: "5-second descent",
            },
            defaultImagePath:
              "/assets/exercises/male_ub_pro_one_arm_push_up.webp",
          },
          // Hearts — Handstand / Vertical Push family
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/male_ub_adv_handstand_hold_stena.webp",
                isIsometric: true,
                eachLeg: false,
              },
              3: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/male_ub_adv_handstand_hold_stena.webp",
                isIsometric: true,
                eachLeg: false,
              },
              4: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/male_ub_adv_handstand_hold_stena.webp",
                isIsometric: true,
                eachLeg: false,
              },
              5: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/male_ub_adv_handstand_hold_stena.webp",
                isIsometric: true,
                eachLeg: false,
              },
              6: {
                exerciseName: "Handstand Push-up Negative",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              7: {
                exerciseName: "Handstand Push-up Negative",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              8: {
                exerciseName: "Handstand Push-up Negative",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              9: {
                exerciseName: "Handstand Push-up Negative",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              10: {
                exerciseName: "Handstand Push-up",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Handstand Push-up",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Handstand Push-up",
                imagePath:
                  "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Freestanding Handstand Attempt",
              imagePath: "/assets/exercises/decks/male_ub_adv_handstand_hold_bez_stena.webp",
              isIsometric: true,
              specialInstruction:
                "Kick up from wall, hold max time, running timer counts up",
            },
            defaultImagePath:
              "/assets/exercises/male_ub_pro_handstand_hold.webp",
          },
          // Diamonds — Pull-up family
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_wide_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              7: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_wide_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              8: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_wide_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              9: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_pro_wide_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              // Pull-up with Pause belongs in Pro (moved from Advanced).
              10: {
                exerciseName: "Pull-up with Pause",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold at top",
              },
              11: {
                exerciseName: "Pull-up with Pause",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold at top",
              },
              12: {
                exerciseName: "Pull-up with Pause",
                imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold at top",
              },
            },
            queen: {
              exerciseName: "L-sit Pull-up",
              imagePath: "/assets/exercises/decks/male_ub_pro_l_sit_pull_up.webp",
              reps: 3,
              specialInstruction: "3 reps, legs parallel",
            },
            defaultImagePath:
              "/assets/exercises/male_ub_pro_normal_pull_up.webp",
          },
          // Clubs — Dip / Ring family
          // Trainer report: Clubs was Parallel Bar Dip from 2 to 12.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Full depth, full lockout at top",
              },
              3: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Full depth, full lockout at top",
              },
              4: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Full depth, full lockout at top",
              },
              5: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/male_ub_adv_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Full depth, full lockout at top",
              },
              6: {
                exerciseName: "Explosive Dip",
                imagePath: "/assets/exercises/male_ub_pro_explosive_dip.webp",
                eachLeg: false,
                specialInstruction: "Drive up fast, hands leave the bars if you can",
              },
              7: {
                exerciseName: "Explosive Dip",
                imagePath: "/assets/exercises/male_ub_pro_explosive_dip.webp",
                eachLeg: false,
                specialInstruction: "Drive up fast, hands leave the bars if you can",
              },
              8: {
                exerciseName: "Explosive Dip",
                imagePath: "/assets/exercises/male_ub_pro_explosive_dip.webp",
                eachLeg: false,
                specialInstruction: "Drive up fast, hands leave the bars if you can",
              },
              9: {
                exerciseName: "Explosive Dip",
                imagePath: "/assets/exercises/male_ub_pro_explosive_dip.webp",
                eachLeg: false,
                specialInstruction: "Drive up fast, hands leave the bars if you can",
              },
              10: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/male_ub_pro_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Shoulders below elbows, 2 sec pause at the bottom",
              },
              11: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/male_ub_pro_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Shoulders below elbows, 2 sec pause at the bottom",
              },
              12: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/male_ub_pro_deep_dip.webp",
                eachLeg: false,
                specialInstruction: "Shoulders below elbows, 2 sec pause at the bottom",
              },
            },
            queen: {
              exerciseName: "Deep Dip",
              imagePath: "/assets/exercises/decks/male_ub_pro_deep_dip.webp",
              reps: 8,
              specialInstruction: "8 reps, 5 sec down, shoulders below elbows",
            },
            defaultImagePath: "/assets/exercises/male_ub_pro_deep_dip.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/decks/male_ub_pro_joker_combo_finisher_pro.webp",
          comboList: [
            {
              reps: 5,
              exerciseName: "One-arm Push-up",
              eachSide: true,
              imagePath: "/assets/exercises/decks/male_ub_pro_one_arm_push_up.webp",
            },
            {
              reps: 5,
              exerciseName: "Handstand Push-up Negative",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_pro_hspu_add_an_explanation_that_people_can.webp",
            },
            {
              reps: 5,
              exerciseName: "Pull-up",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_pro_normal_pull_up.webp",
            },
            {
              reps: 5,
              exerciseName: "Parallel Bar Dip",
              eachLeg: false,
              imagePath: "/assets/exercises/decks/male_ub_pro_deep_dip.webp",
            },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
      // Female Upper Body Pro deck — elite skill work.
      // Identity: name 'Upper Body — Pro (Women)', subtitle 'Archer push-ups,
      // pull-ups and elite skill work', equipment 'Pull-up bar + parallel bars'.
      female: {
        suits: {
          // Spades — Archer / Typewriter Push-up family
          // Trainer report: Spades duplicated the Hearts handstand suit.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              3: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              4: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              5: {
                exerciseName: "Archer Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_archer_push_up.webp",
                eachSide: true,
                specialInstruction: "One arm presses while the other extends sideways",
              },
              6: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              7: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              8: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              9: {
                exerciseName: "Tricep Push-up",
                imagePath: "/assets/exercises/decks/female_ub_beg_img_lg3srflg3srflg3s.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              10: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec pause at the bottom",
              },
              11: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec pause at the bottom",
              },
              12: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
                specialInstruction: "2 sec pause at the bottom",
              },
            },
            queen: {
              exerciseName: "Decline Push-up",
              imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
              eachLeg: false,
              reps: 12,
              specialInstruction: "3 sec down, 2 sec pause at the bottom",
            },
            defaultImagePath: "/assets/exercises/normal push up.webp",
          },
          // Hearts — Handstand / Vertical Push family
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/female_ub_pro_wall_handstand_hold.webp",
                isIsometric: true,
                eachLeg: false,
              },
              3: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/female_ub_pro_wall_handstand_hold.webp",
                isIsometric: true,
                eachLeg: false,
              },
              4: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/female_ub_pro_wall_handstand_hold.webp",
                isIsometric: true,
                eachLeg: false,
              },
              5: {
                exerciseName: "Wall Handstand Hold",
                imagePath: "/assets/exercises/decks/female_ub_pro_wall_handstand_hold.webp",
                isIsometric: true,
                eachLeg: false,
              },
              6: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              7: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              8: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              9: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
                specialInstruction: "5-second descent",
              },
              10: {
                exerciseName: "Handstand Push-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Handstand Push-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Handstand Push-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Freestanding Handstand Attempt",
              imagePath: "/assets/exercises/decks/female_fb_pro_freestanding_handstand_attempt.webp",
              isIsometric: true,
              specialInstruction:
                "Kick up from wall, hold max time, running timer counts up",
            },
            defaultImagePath: "/assets/exercises/pike hold.webp",
          },
          // Diamonds — Pull-up family
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_img_cf5vvacf5vvacf5v.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              3: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_img_cf5vvacf5vvacf5v.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              4: {
                exerciseName: "Pull-up with Pause",
                imagePath: "/assets/exercises/decks/female_ub_adv_pull_with_pause.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold at top",
              },
              5: {
                exerciseName: "Pull-up with Pause",
                imagePath: "/assets/exercises/decks/female_ub_adv_pull_with_pause.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold at top",
              },
              6: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_img_cf5vvacf5vvacf5v.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              7: {
                exerciseName: "Wide Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_img_cf5vvacf5vvacf5v.webp",
                eachLeg: false,
                specialInstruction: "Hands 15 cm wider each side",
              },
              8: {
                exerciseName: "Close Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, hands nearly touching at bar centre",
              },
              9: {
                exerciseName: "Close Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, hands nearly touching at bar centre",
              },
              10: {
                exerciseName: "Close Grip Pull-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Overhand grip, hands nearly touching at bar centre",
              },
              11: {
                exerciseName: "Close Grip Chin-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_close_grip_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, hands nearly touching at bar centre",
              },
              12: {
                exerciseName: "Close Grip Chin-up",
                imagePath: "/assets/exercises/decks/female_ub_pro_close_grip_chin_up.webp",
                eachLeg: false,
                specialInstruction: "Underhand grip, hands nearly touching at bar centre",
              },
            },
            queen: {
              exerciseName: "L-sit Pull-up",
              imagePath: "/assets/exercises/decks/female_ub_pro_l_sit_pull_up.webp",
              reps: 3,
              specialInstruction: "3 reps, legs parallel",
            },
            defaultImagePath: "/assets/exercises/normal_pullup.webp",
          },
          // Clubs — Dip / Ring family
          // Trainer report: Clubs was Parallel Bar Dip from 2 to 12.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_pro_tricep_dip_parallel_bar.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_pro_tricep_dip_parallel_bar.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_pro_tricep_dip_parallel_bar.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Parallel Bar Dip",
                imagePath: "/assets/exercises/decks/female_ub_pro_tricep_dip_parallel_bar.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Slow Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_slow_dip.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              7: {
                exerciseName: "Slow Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_slow_dip.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              8: {
                exerciseName: "Slow Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_slow_dip.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              9: {
                exerciseName: "Slow Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_slow_dip.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              10: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
                eachLeg: false,
                specialInstruction: "Lean forward, full depth",
              },
              11: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
                eachLeg: false,
                specialInstruction: "Lean forward, full depth",
              },
              12: {
                exerciseName: "Deep Dip",
                imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
                eachLeg: false,
                specialInstruction: "Lean forward, full depth",
              },
            },
            queen: {
              exerciseName: "Deep Dip",
              imagePath: "/assets/exercises/decks/female_ub_adv_chest_dip.webp",
              reps: 8,
              specialInstruction: "8 reps, 5 sec down, lean forward",
            },
            defaultImagePath: "/assets/exercises/dips.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            {
              reps: 5,
              exerciseName: "Archer Push-up",
              imagePath: "/assets/exercises/decks/female_ub_adv_archer_push_up.webp",
              eachSide: true,
            },
            {
              reps: 5,
              exerciseName: "Handstand Push-up Negative", imagePath: "/assets/exercises/decks/female_ub_pro_handstand_push_up.webp",
              eachLeg: false,
            },
            { reps: 5, exerciseName: "Pull-up", imagePath: "/assets/exercises/decks/female_ub_adv_pull_with_pause.webp", eachLeg: false },
            { reps: 5, exerciseName: "Parallel Bar Dip", imagePath: "/assets/exercises/decks/female_ub_pro_tricep_dip_parallel_bar.webp", eachLeg: false },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
  },
  LowerBody: {
    Beginner: {
      // Rich config for Outdoor Lower Body Beginner deck
      male: {
        suits: {
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Regular Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Regular Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Regular Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Regular Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Regular Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Regular Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Squat Hold",
              imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
              holdSeconds: 15,
              specialInstruction: "Hold 15 sec",
            },
            defaultImagePath: "/assets/exercises/normal_squat.webp",
          },
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Slow Alternating Lunge",
              imagePath: "/assets/exercises/decks/male_lb_all_slow_lunge.webp",
              eachLeg: true,
              reps: 8,
              specialInstruction: "8 reps · 3 sec down / 3 sec up",
            },
            defaultImagePath: "/assets/exercises/front_lunge.webp",
          },
          // Trainer report: High Knee March is cardio, not strength.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
                specialInstruction: "3 sec down",
              },
              11: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
                specialInstruction: "3 sec down",
              },
              12: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
                specialInstruction: "3 sec down",
              },
            },
            queen: {
              exerciseName: "Curtsy Lunge",
              imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
              eachLeg: true,
              reps: 10,
              specialInstruction: "Slow, 3 sec down",
            },
            defaultImagePath: "/assets/exercises/step_up.webp",
          },
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_lunge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_lunge.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_lunge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_lunge.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Wall Sit",
              imagePath: "/assets/exercises/decks/male_lb_all_untitled_design.webp",
              holdSeconds: 20,
              specialInstruction: "Back flat against the wall",
            },
            defaultImagePath: "/assets/exercises/calf_raise.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo (Lower Body)",
          imagePath: "/assets/exercises/lb_beginner_combo.webp",
          comboList: [
            { reps: 6, exerciseName: "Regular Squat", imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp", eachLeg: false },
            { reps: 6, exerciseName: "Forward Lunge", imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp", eachLeg: true },
            { reps: 6, exerciseName: "Step-Up", imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp", eachLeg: true },
            { reps: 8, exerciseName: "Calf Raise", imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp", eachLeg: false },
          ],
        },
      } as DeckExerciseConfig,
      // Female Lower Body Beginner deck — mirrors LowerBody.Beginner.male shape.
      // Identity: name 'Lower Body — Beginner (Women)', subtitle 'Squats, glute
      // bridges and lunges — build from the ground up', equipment None (wall sit
      // uses a wall). 4 suits: Spades=Squat Progression, Hearts=Glute Bridge
      // Progression, Diamonds=Lunge Progression, Clubs=Calf & Stability.
      female: {
        suits: {
          // Spades — Squat Progression
          // Trainer report: Narrow Squat on 10-12 was easier than Sumo.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              7: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              8: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              9: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp",
                eachLeg: false,
                specialInstruction: "3 sec down",
              },
              10: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
                specialInstruction: "Slow and deep",
              },
              11: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
                specialInstruction: "Slow and deep",
              },
              12: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
                specialInstruction: "Slow and deep",
              },
            },
            queen: {
              exerciseName: "Wall Sit",
              imagePath: "/assets/exercises/decks/female_lb_beg_wall_sit.webp",
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction: "Back flat against the wall",
            },
            defaultImagePath: "/assets/exercises/normal_squat.webp",
          },
          // Hearts — Glute Bridge Progression
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Elevated Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_beg_elevated_hip_thrust.webp",
                eachLeg: false,
                specialInstruction: "shoulders on bench",
              },
              11: {
                exerciseName: "Elevated Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_beg_elevated_hip_thrust.webp",
                eachLeg: false,
                specialInstruction: "shoulders on bench",
              },
              12: {
                exerciseName: "Elevated Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_beg_elevated_hip_thrust.webp",
                eachLeg: false,
                specialInstruction: "shoulders on bench",
              },
            },
            queen: {
              exerciseName: "Glute Bridge Pulse",
              imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
              eachLeg: false,
              reps: 20,
              specialInstruction: "20 pulses at top, no full lowering",
            },
            defaultImagePath: "/assets/exercises/glute bridge.webp",
          },
          // Diamonds — Lunge Progression
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/female lunge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/female lunge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/female lunge.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/female lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_lateral_lunge.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_lateral_lunge.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Lateral Lunge",
                imagePath: "/assets/exercises/decks/female_lb_beg_lateral_lunge.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Walking Lunge",
              imagePath: "/assets/exercises/decks/female_lb_beg_walking_lunge.webp",
              eachLeg: true,
              reps: 10,
              specialInstruction: "10 steps forward",
            },
            defaultImagePath: "/assets/exercises/reverse_lunge.webp",
          },
          // Clubs — Calf & Stability
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Standing Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_calf_raise.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Standing Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_calf_raise.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Standing Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_calf_raise.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Standing Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_calf_raise.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_calf_raise.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_calf_raise.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_calf_raise.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Single-Leg Balance Hold",
              imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_hold.webp",
              isIsometric: true,
              holdSeconds: 20,
              eachSide: true,
              specialInstruction: "Hold 20 sec each side, eyes fixed",
            },
            defaultImagePath: "/assets/exercises/calf_raise.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo (Lower Body)",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 10, exerciseName: "Sumo Squat", imagePath: "/assets/exercises/decks/female_lb_beg_sumo_squat.webp", eachLeg: false },
            {
              reps: 10,
              exerciseName: "Single-Leg Glute Bridge", imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
              eachSide: true,
            },
            { reps: 10, exerciseName: "Reverse Lunge", imagePath: "/assets/exercises/decks/female_lb_beg_reverse_lunge.webp", eachSide: true },
            { reps: 10, exerciseName: "Step-Up", imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp", eachSide: true },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Advanced: {
      // Rich config for Outdoor Lower Body Advanced deck
      male: {
        suits: {
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Squat Hold",
              imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
              holdSeconds: 30,
              specialInstruction: "Hold 30 sec",
            },
            defaultImagePath: "/assets/exercises/jump_squat.webp",
          },
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Lateral Lunge",
              imagePath: "/assets/exercises/decks/male_lb_all_lateral_lunge.webp",
              eachLeg: true,
              reps: 12,
              specialInstruction: "12 reps each leg",
            },
            defaultImagePath: "/assets/exercises/walking_lunge.webp",
          },
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Lateral Bound",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
                eachSide: true,
              },
              5: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Lateral Bound",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
                eachSide: true,
              },
              8: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Lateral Bound",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
                eachSide: true,
              },
              11: {
                exerciseName: "Step-Up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Tuck Jump",
              imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
              eachLeg: false,
              reps: 10,
              specialInstruction: "10 reps",
            },
            defaultImagePath: "/assets/exercises/step_up.webp",
          },
          // Wall Sit seconds = card value x 5 (was 56/52/39 s, not tied to the card).
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Wall Sit",
                imagePath: "/assets/exercises/decks/male_lb_all_untitled_design.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
              },
              5: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Wall Sit",
                imagePath: "/assets/exercises/decks/male_lb_all_untitled_design.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 35,
              },
              8: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_calf_raise.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Wall Sit",
                imagePath: "/assets/exercises/decks/male_lb_all_untitled_design.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 50,
              },
              11: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Wall Sit",
              imagePath: "/assets/exercises/decks/male_lb_all_untitled_design.webp",
              holdSeconds: 45,
              specialInstruction: "Back flat against the wall",
            },
            defaultImagePath: "/assets/exercises/calf_raise.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 10, exerciseName: "Jump Squat", imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp", eachLeg: false },
            { reps: 10, exerciseName: "Walking Lunge", imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp", eachLeg: false },
            { reps: 10, exerciseName: "Single-Leg Calf Raise", imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp", eachLeg: true },
            { reps: 10, exerciseName: "Broad Jump", imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp", eachLeg: false },
          ],
        },
      } as DeckExerciseConfig,
      female: {
        suits: {
          // Spades — Bulgarian Split Squat Progression
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Deficit Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bg_split_squat_deficit.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Deficit Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bg_split_squat_deficit.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Deficit Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bg_split_squat_deficit.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Bulgarian Split Squat Hold",
              imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat_hold.webp",
              eachLeg: true,
              isIsometric: true,
              holdSeconds: 20,
              specialInstruction: "Hold bottom position 20 seconds each leg",
            },
            defaultImagePath: "/assets/exercises/bulgarian split squat.webp",
          },
          // Hearts — Hip Thrust & Hamstring Progression
          // Trainer report: Single-Leg Hip Thrust ran 2 to 12.
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
                specialInstruction: "2 sec squeeze at the top",
              },
              3: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
                specialInstruction: "2 sec squeeze at the top",
              },
              4: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
                specialInstruction: "2 sec squeeze at the top",
              },
              5: {
                exerciseName: "Two-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_glute_bridge.webp",
                eachLeg: false,
                specialInstruction: "2 sec squeeze at the top",
              },
              6: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Hip Thrust Pulse",
              imagePath: "/assets/exercises/decks/female_lb_adv_hip_thrust_pulse.webp",
              eachLeg: false,
              reps: 20,
              specialInstruction: "20 pulses, no full lowering",
            },
            defaultImagePath: "/assets/exercises/hip thrust.webp",
          },
          // Diamonds — Plyometric Lunge Progression
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Jumping Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Jumping Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jumping Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Jumping Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Single-Leg RDL",
                imagePath: "/assets/exercises/decks/female_lb_adv_singel_leg_rdl_per_leg.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Single-Leg RDL",
                imagePath: "/assets/exercises/decks/female_lb_adv_singel_leg_rdl_per_leg.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Single-Leg RDL",
                imagePath: "/assets/exercises/decks/female_lb_adv_singel_leg_rdl_per_leg.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Continuous Jump Lunge",
              imagePath: "/assets/exercises/decks/female_lb_adv_continuous_swithcing_the_legs_every_jump.webp",
              eachLeg: false,
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction: "30 seconds max reps",
            },
            defaultImagePath: "/assets/exercises/jump lunge.webp",
          },
          // Clubs — Glute Isolation
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Glute Kickback",
                imagePath: "/assets/exercises/decks/female_lb_adv_glute_kickback.webp",
                eachSide: true,
              },
              3: {
                exerciseName: "Glute Kickback",
                imagePath: "/assets/exercises/decks/female_lb_adv_glute_kickback.webp",
                eachSide: true,
              },
              4: {
                exerciseName: "Glute Kickback",
                imagePath: "/assets/exercises/decks/female_lb_adv_glute_kickback.webp",
                eachSide: true,
              },
              5: {
                exerciseName: "Glute Kickback",
                imagePath: "/assets/exercises/decks/female_lb_adv_glute_kickback.webp",
                eachSide: true,
              },
              6: {
                exerciseName: "Fire Hydrant",
                imagePath: "/assets/exercises/decks/female_lb_adv_fire_hydrant.webp",
                eachSide: true,
              },
              7: {
                exerciseName: "Fire Hydrant",
                imagePath: "/assets/exercises/decks/female_lb_adv_fire_hydrant.webp",
                eachSide: true,
              },
              8: {
                exerciseName: "Fire Hydrant",
                imagePath: "/assets/exercises/decks/female_lb_adv_fire_hydrant.webp",
                eachSide: true,
              },
              9: {
                exerciseName: "Fire Hydrant",
                imagePath: "/assets/exercises/decks/female_lb_adv_fire_hydrant.webp",
                eachSide: true,
              },
              10: {
                exerciseName: "Donkey Kick Pulse",
                imagePath: "/assets/exercises/decks/female_lb_adv_donkey_kick_per_leg.webp",
                eachSide: true,
                specialInstruction: "Small pulses at top",
              },
              11: {
                exerciseName: "Donkey Kick Pulse",
                imagePath: "/assets/exercises/decks/female_lb_adv_donkey_kick_per_leg.webp",
                eachSide: true,
                specialInstruction: "Small pulses at top",
              },
              12: {
                exerciseName: "Donkey Kick Pulse",
                imagePath: "/assets/exercises/decks/female_lb_adv_donkey_kick_per_leg.webp",
                eachSide: true,
                specialInstruction: "Small pulses at top",
              },
            },
            queen: {
              exerciseName: "Clamshell",
              imagePath: "/assets/exercises/decks/female_lb_adv_clamshell.webp",
              eachSide: true,
              reps: 12,
            },
            defaultImagePath: "/assets/exercises/glute kickback.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            {
              reps: 6,
              exerciseName: "Split Squat", imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
              eachSide: true,
            },
            {
              reps: 6,
              exerciseName: "Single-Leg Hip Thrust", imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
              eachSide: true,
            },
            {
              reps: 6,
              exerciseName: "Jump Lunge", imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
              eachLeg: false,
            },
            {
              reps: 10,
              exerciseName: "Glute Kickback", imagePath: "/assets/exercises/decks/female_lb_adv_glute_kickback.webp",
              eachSide: true,
            },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Pro: {
      // Rich config for Outdoor Lower Body Pro deck
      // "Explosive, single-leg, and plyometric — maximum output"
      male: {
        suits: {
          // Trainer report: too many jump families; Spades keeps one.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
                specialInstruction: "3 sec down, no bounce",
              },
              11: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
                specialInstruction: "3 sec down, no bounce",
              },
              12: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp",
                eachLeg: true,
                specialInstruction: "3 sec down, no bounce",
              },
            },
            queen: {
              exerciseName: "Squat Hold",
              imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
              holdSeconds: 45,
              isIsometric: true,
              specialInstruction: "Hold 45 seconds",
            },
            defaultImagePath: "/assets/exercises/pistol_squat_pro.webp",
          },
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_bg_split_squat.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_bg_split_squat.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_bg_split_squat.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Curtsy Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_cursty_lunge.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_bg_split_squat.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Lunge with Knee Drive",
              imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
              eachLeg: true,
              reps: 12,
              specialInstruction: "12 reps each leg",
            },
            defaultImagePath: "/assets/exercises/jumping_lunges.webp",
          },
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Lateral Bound",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
                eachSide: true,
              },
              5: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Lateral Bound",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
                eachSide: true,
              },
              8: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Lateral Bound",
                imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
                eachSide: true,
              },
              11: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Single-Leg Step-Up",
              imagePath: "/assets/exercises/decks/male_lb_all_one_leg_step_up.webp",
              eachLeg: true,
              reps: 10,
              specialInstruction: "10 reps each leg",
            },
            defaultImagePath: "/assets/exercises/tuck_jump.webp",
          },
          // Single-Leg Wall Sit seconds = card value x 3 (were 20/22/45/48 s).
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Single-Leg Wall Sit",
                imagePath: "/assets/exercises/decks/male_lb_all_single_leg_wall_sit.webp",
                eachLeg: true,
                isIsometric: true,
                holdSeconds: 18,
              },
              7: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Single-Leg Calf Raise",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Single-Leg Wall Sit",
                imagePath: "/assets/exercises/decks/male_lb_all_single_leg_wall_sit.webp",
                eachLeg: true,
                isIsometric: true,
                holdSeconds: 27,
              },
              10: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Single-Leg Wall Sit",
                imagePath: "/assets/exercises/decks/male_lb_all_single_leg_wall_sit.webp",
                eachLeg: true,
                isIsometric: true,
                holdSeconds: 36,
              },
            },
            queen: {
              exerciseName: "Single-Leg Wall Sit",
              imagePath: "/assets/exercises/decks/male_lb_all_single_leg_wall_sit.webp",
              eachLeg: true,
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction: "30 seconds each leg",
            },
            defaultImagePath: "/assets/exercises/single_leg_calf_raise.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 10, exerciseName: "Pistol Squat", imagePath: "/assets/exercises/decks/male_lb_all_pistol_squat.webp", eachLeg: true },
            { reps: 10, exerciseName: "Jumping Lunges", imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp", eachLeg: false },
            { reps: 10, exerciseName: "Tuck Jump", imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp", eachLeg: false },
            { reps: 10, exerciseName: "Single-Leg Calf Raise", imagePath: "/assets/exercises/decks/male_lb_all_one_leg_calf_raise.webp", eachLeg: true },
          ],
        },
      } as DeckExerciseConfig,
      // Female Lower Body Pro deck — pistol squats, explosive jumps and
      // single-leg mastery. Identity: name 'Lower Body — Pro (Women)',
      // difficulty Pro, gender female, subtitle 'Pistol squats, explosive jumps
      // and single-leg mastery'.
      female: {
        suits: {
          // Spades — Pistol Squat Progression (each leg)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Assisted Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
              3: {
                exerciseName: "Assisted Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
              4: {
                exerciseName: "Assisted Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
              5: {
                exerciseName: "Assisted Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
              6: {
                exerciseName: "Box Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat_with_box_chair_assisted_ove.webp",
                eachLeg: true,
                reps: 5,
              },
              7: {
                exerciseName: "Box Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat_with_box_chair_assisted_ove.webp",
                eachLeg: true,
                reps: 5,
              },
              8: {
                exerciseName: "Box Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat_with_box_chair_assisted_ove.webp",
                eachLeg: true,
                reps: 5,
              },
              9: {
                exerciseName: "Box Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat_with_box_chair_assisted_ove.webp",
                eachLeg: true,
                reps: 5,
              },
              10: {
                exerciseName: "Full Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
              11: {
                exerciseName: "Full Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
              12: {
                exerciseName: "Full Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp",
                eachLeg: true,
                reps: 5,
              },
            },
            queen: {
              exerciseName: "Pistol Squat Hold",
              imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat_hold.webp",
              eachLeg: true,
              isIsometric: true,
              holdSeconds: 15,
              specialInstruction:
                "15 sec each leg",
            },
            defaultImagePath: "/assets/exercises/pistol squat.webp",
          },
          // Hearts — Explosive Jump Progression
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_jumping_sqaut.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_jumping_sqaut.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_jumping_sqaut.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_jumping_sqaut.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "30-second Max Jump Squats",
              imagePath: "/assets/exercises/decks/female_lb_pro_jumping_sqaut.webp",
              eachLeg: false,
              holdSeconds: 30,
              reps: 0,
              specialInstruction: "30 sec, max reps",
            },
            defaultImagePath: "/assets/exercises/jump_squat.webp",
          },
          // Diamonds — Single-Leg Posterior Chain
          // Trainer report: 10-12 went back to Assisted Shrimp.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Assisted Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_shrimp_squat.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Assisted Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_shrimp_squat.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Assisted Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_shrimp_squat.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Assisted Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_assisted_shrimp_squat.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
                specialInstruction: "3 sec down, hold your back foot",
              },
              11: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
                specialInstruction: "3 sec down, hold your back foot",
              },
              12: {
                exerciseName: "Shrimp Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp",
                eachLeg: true,
                specialInstruction: "3 sec down, hold your back foot",
              },
            },
            queen: {
              exerciseName: "Single-Leg Good Morning",
              imagePath: "/assets/exercises/decks/female_lb_pro_single_leg_good_morning.webp",
              eachSide: true,
              reps: 8,
              specialInstruction: "8 reps each side",
            },
            defaultImagePath: "/assets/exercises/shrimp squat.webp",
          },
          // Clubs — Hip Abduction & Lateral Power
          // Trainer report: Clubs duplicated the Spades pistol suit; this is the hinge.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Single-Leg Glute Bridge",
                imagePath: "/assets/exercises/decks/female_lb_beg_single_leg_glute_bridge.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Single-Leg Hip Thrust",
                imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Single-Leg RDL",
                imagePath: "/assets/exercises/decks/female_lb_adv_singel_leg_rdl_per_leg.webp",
                eachLeg: true,
                specialInstruction: "Slow, hips square",
              },
              11: {
                exerciseName: "Single-Leg RDL",
                imagePath: "/assets/exercises/decks/female_lb_adv_singel_leg_rdl_per_leg.webp",
                eachLeg: true,
                specialInstruction: "Slow, hips square",
              },
              12: {
                exerciseName: "Single-Leg RDL",
                imagePath: "/assets/exercises/decks/female_lb_adv_singel_leg_rdl_per_leg.webp",
                eachLeg: true,
                specialInstruction: "Slow, hips square",
              },
            },
            queen: {
              exerciseName: "Single-Leg Hip Thrust",
              imagePath: "/assets/exercises/decks/female_lb_adv_single_leg_hipthrust.webp",
              eachLeg: true,
              reps: 12,
              specialInstruction: "2 sec squeeze at the top",
            },
            defaultImagePath: "/assets/exercises/lateral bound.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 3, exerciseName: "Full Pistol Squat", imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp", eachLeg: true },
            { reps: 5, exerciseName: "Tuck Jump", imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp", eachLeg: false },
            { reps: 3, exerciseName: "Shrimp Squat", imagePath: "/assets/exercises/decks/female_lb_pro_shrimp_squat.webp", eachLeg: true },
            { reps: 5, exerciseName: "Lateral Bound", eachLeg: true },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
  },
  Core: {
    // Core decks — isometric holds, repetition core, dynamic core, and back/extension.
    // Spades=plank/side plank holds, Hearts=leg raise/crunch/sit-up reps,
    // Diamonds=mountain climber/bicycle crunch/v-up/russian twist dynamic,
    // Clubs=superman hold/pike hold back/extension holds.
    Beginner: {
      male: {
        suits: {
          // Spades — Plank family (Plank / Plank Hold / Queen=Plank Hold)
          // Trainer report: Spades and Diamonds were both planks.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/male_core_beg_plank_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 10,
              },
              3: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/male_core_beg_plank_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
              },
              4: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/male_core_beg_plank_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
              },
              5: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/male_core_beg_plank_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 25,
              },
              6: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/male_core_beg_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 18,
              },
              7: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/male_core_beg_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 21,
              },
              8: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/male_core_beg_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 24,
              },
              9: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/male_core_beg_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 27,
              },
              10: {
                exerciseName: "Plank with Shoulder Tap",
                imagePath: "/assets/exercises/male_core_beg_plank_shoulder_tap.webp",
                eachLeg: false,
                eachSide: true,
              },
              11: {
                exerciseName: "Plank with Shoulder Tap",
                imagePath: "/assets/exercises/male_core_beg_plank_shoulder_tap.webp",
                eachLeg: false,
                eachSide: true,
              },
              12: {
                exerciseName: "Plank with Shoulder Tap",
                imagePath: "/assets/exercises/male_core_beg_plank_shoulder_tap.webp",
                eachLeg: false,
                eachSide: true,
              },
            },
            queen: {
              exerciseName: "Plank Hold",
              imagePath: "/assets/exercises/decks/male_core_beg_plank.webp",
              isIsometric: true,
              holdSeconds: 40,
              specialInstruction:
                "Straight line from head to heels",
            },
            defaultImagePath: "/assets/exercises/plank.webp",
          },
          // Hearts — Repetition core (Crunch / Leg Raise / Queen=Sit-up)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Crunch",
                imagePath: "/assets/exercises/male_core_beg_crunch.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Crunch",
                imagePath: "/assets/exercises/male_core_beg_crunch.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Crunch",
                imagePath: "/assets/exercises/male_core_beg_crunch.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Crunch",
                imagePath: "/assets/exercises/male_core_beg_crunch.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/male_core_beg_reverse_crunch.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/male_core_beg_reverse_crunch.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/male_core_beg_reverse_crunch.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/male_core_beg_reverse_crunch.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Leg Raise",
                imagePath: "/assets/exercises/decks/male_core_beg_lying_leg_raise.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Leg Raise",
                imagePath: "/assets/exercises/decks/male_core_beg_lying_leg_raise.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Leg Raise",
                imagePath: "/assets/exercises/decks/male_core_beg_lying_leg_raise.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Sit-up",
              imagePath: "/assets/exercises/decks/male_core_beg_sit_up.webp",
              reps: 12,
              specialInstruction: "Full range of motion",
            },
            defaultImagePath: "/assets/exercises/normal_squat.webp",
          },
          // Diamonds — Dynamic core (Mountain Climber / Queen=Bicycle Crunch)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/male_core_beg_dead_bug.webp",
                eachLeg: false,
                eachSide: true,
              },
              3: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/male_core_beg_dead_bug.webp",
                eachLeg: false,
                eachSide: true,
              },
              4: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/male_core_beg_dead_bug.webp",
                eachLeg: false,
                eachSide: true,
              },
              5: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/male_core_beg_dead_bug.webp",
                eachLeg: false,
                eachSide: true,
              },
              6: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/male_core_beg_bird_dog.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec hold, each side",
              },
              7: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/male_core_beg_bird_dog.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec hold, each side",
              },
              8: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/male_core_beg_bird_dog.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec hold, each side",
              },
              9: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/male_core_beg_bird_dog.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec hold, each side",
              },
              10: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
              11: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
              12: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
            },
            queen: {
              exerciseName: "Bicycle Crunch",
              imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
              reps: 20,
              eachSide: true,
              specialInstruction:
                "Bicycle Crunch - 20 reps each side, slow and controlled",
            },
            defaultImagePath: "/assets/exercises/high_knee_march.webp",
          },
          // Clubs — Back/extension holds (Superman Hold / Queen=Superman Hold)
          // Superman: reps with a pause on low cards, a timed hold on high cards.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              3: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              4: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              5: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              6: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 18,
              },
              7: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 21,
              },
              8: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 24,
              },
              9: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 27,
              },
              10: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 30,
              },
              11: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 33,
              },
              12: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 36,
              },
            },
            queen: {
              exerciseName: "Superman Hold",
              imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
              isIsometric: true,
              holdSeconds: 40,
              specialInstruction:
                "Superman Hold - hold for 40 seconds, lift chest and legs",
            },
            defaultImagePath: "/assets/exercises/superman hold.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/decks/male_core_beg_img_ag85hfag85hfag85.webp",
          comboList: [
            { reps: 12, exerciseName: "Crunch", imagePath: "/assets/exercises/male_core_beg_crunch.webp", eachLeg: false },
            { reps: 10, exerciseName: "Leg Raise", imagePath: "/assets/exercises/decks/male_core_beg_lying_leg_raise.webp", eachLeg: false },
            { reps: 20, exerciseName: "Mountain Climber", imagePath: "/assets/exercises/decks/male_mountain_climber.webp", eachLeg: true },
            { reps: 20, exerciseName: "Superman Hold", imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp", eachLeg: false },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/plank.webp",
        kingImagePath: "/assets/exercises/superman hold.webp",
      } as DeckExerciseConfig,
      // Female Core Beginner deck — mirrors LowerBody.Beginner.female shape.
      // Identity: name 'Core — Beginner (Women)', subtitle 'Planks, crunches and
      // stability — build a strong, balanced core', equipment None. 4 suits:
      // Spades=Plank Progression, Hearts=Crunch Progression, Diamonds=Stability
      // & Anti-Rotation, Clubs=Lower Core.
      female: {
        suits: {
          // Spades — Plank Progression
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_plank.webp",
                reps: 2,
                specialInstruction: "Each rep is a 5 sec hold",
              },
              3: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_plank.webp",
                reps: 3,
                specialInstruction: "Each rep is a 5 sec hold",
              },
              4: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_plank.webp",
                reps: 4,
                specialInstruction: "Each rep is a 5 sec hold",
              },
              5: {
                exerciseName: "Plank Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_plank.webp",
                reps: 5,
                specialInstruction: "Each rep is a 5 sec hold",
              },
              6: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/female_core_beg_side_plank.webp",
                isIsometric: true,
                holdSeconds: 18,
                specialInstruction: "Each side",
              },
              7: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/female_core_beg_side_plank.webp",
                isIsometric: true,
                holdSeconds: 21,
                specialInstruction: "Each side",
              },
              8: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/female_core_beg_side_plank.webp",
                isIsometric: true,
                holdSeconds: 24,
                specialInstruction: "Each side",
              },
              9: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/female_core_beg_side_plank.webp",
                isIsometric: true,
                holdSeconds: 27,
                specialInstruction: "Each side",
              },
              10: {
                exerciseName: "Plank with Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_core_beg_shoulder_tap.webp",
                reps: 10,
              },
              11: {
                exerciseName: "Plank with Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_core_beg_shoulder_tap.webp",
                reps: 11,
              },
              12: {
                exerciseName: "Plank with Shoulder Tap",
                imagePath: "/assets/exercises/decks/female_core_beg_shoulder_tap.webp",
                reps: 12,
              },
            },
            queen: {
              exerciseName: "Long Plank Hold",
              imagePath: "/assets/exercises/decks/female_core_beg_plank.webp",
              isIsometric: true,
              holdSeconds: 45,
              specialInstruction: "on your forearms, straight line from head to heels",
            },
            defaultImagePath: "/assets/exercises/plank hold.webp",
          },
          // Hearts — Crunch Progression
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Basic Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_crunch.webp",
                reps: 2,
              },
              3: {
                exerciseName: "Basic Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_crunch.webp",
                reps: 3,
              },
              4: {
                exerciseName: "Basic Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_crunch.webp",
                reps: 4,
              },
              5: {
                exerciseName: "Basic Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_crunch.webp",
                reps: 5,
              },
              6: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_bicycle_crunch.webp",
                reps: 6,
                specialInstruction: "elbow to opposite knee, slow",
              },
              7: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_bicycle_crunch.webp",
                reps: 7,
                specialInstruction: "elbow to opposite knee, slow",
              },
              8: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_bicycle_crunch.webp",
                reps: 8,
                specialInstruction: "elbow to opposite knee, slow",
              },
              9: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_bicycle_crunch.webp",
                reps: 9,
                specialInstruction: "elbow to opposite knee, slow",
              },
              10: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_reverse_crunch.webp",
                reps: 10,
                specialInstruction:
                  "pull knees to chest lifting hips off floor",
              },
              11: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_reverse_crunch.webp",
                reps: 11,
                specialInstruction:
                  "pull knees to chest lifting hips off floor",
              },
              12: {
                exerciseName: "Reverse Crunch",
                imagePath: "/assets/exercises/decks/female_core_beg_reverse_crunch.webp",
                reps: 12,
                specialInstruction:
                  "pull knees to chest lifting hips off floor",
              },
            },
            queen: {
              exerciseName: "Slow Crunch",
              imagePath: "/assets/exercises/decks/female_core_beg_crunch.webp",
              reps: 5,
              specialInstruction:
                "5 reps, 3-second ascent and 3-second descent each rep",
            },
            defaultImagePath: "/assets/exercises/crunch.webp",
          },
          // Diamonds — Stability & Anti-Rotation
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/female_bird_dog.webp",
                eachSide: true,
                reps: 2,
                specialInstruction: "2 sec hold, each side",
              },
              3: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/female_bird_dog.webp",
                eachSide: true,
                reps: 3,
                specialInstruction: "2 sec hold, each side",
              },
              4: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/female_bird_dog.webp",
                eachSide: true,
                reps: 4,
                specialInstruction: "2 sec hold, each side",
              },
              5: {
                exerciseName: "Bird Dog",
                imagePath: "/assets/exercises/female_bird_dog.webp",
                eachSide: true,
                reps: 5,
                specialInstruction: "2 sec hold, each side",
              },
              6: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/decks/female_core_beg_dead_bug.webp",
                eachSide: true,
                reps: 6,
                specialInstruction: "each side",
              },
              7: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/decks/female_core_beg_dead_bug.webp",
                eachSide: true,
                reps: 7,
                specialInstruction: "each side",
              },
              8: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/decks/female_core_beg_dead_bug.webp",
                eachSide: true,
                reps: 8,
                specialInstruction: "each side",
              },
              9: {
                exerciseName: "Dead Bug",
                imagePath: "/assets/exercises/decks/female_core_beg_dead_bug.webp",
                eachSide: true,
                reps: 9,
                specialInstruction: "each side",
              },
              10: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_superman_hold.webp",
                isIsometric: true,
                holdSeconds: 10,
                specialInstruction: "2 sec hold",
              },
              11: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_superman_hold.webp",
                isIsometric: true,
                holdSeconds: 11,
                specialInstruction: "2 sec hold",
              },
              12: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/female_core_beg_superman_hold.webp",
                isIsometric: true,
                holdSeconds: 12,
                specialInstruction: "2 sec hold",
              },
            },
            queen: {
              exerciseName: "Bear Crawl Hold",
              imagePath: "/assets/exercises/decks/female_core_beg_bear_crawl_hold.webp",
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction:
                "knees 2 cm off floor, hold 30 seconds",
            },
            defaultImagePath: "/assets/exercises/female_bird_dog.webp",
          },
          // Clubs — Lower Core
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Seated Knee Tuck",
                imagePath: "/assets/exercises/decks/female_core_beg_seated_knee_tuck.webp",
                reps: 2,
                specialInstruction: "Sit, lean back on your hands, pull the knees to the chest",
              },
              3: {
                exerciseName: "Seated Knee Tuck",
                imagePath: "/assets/exercises/decks/female_core_beg_seated_knee_tuck.webp",
                reps: 3,
                specialInstruction: "Sit, lean back on your hands, pull the knees to the chest",
              },
              4: {
                exerciseName: "Seated Knee Tuck",
                imagePath: "/assets/exercises/decks/female_core_beg_seated_knee_tuck.webp",
                reps: 4,
                specialInstruction: "Sit, lean back on your hands, pull the knees to the chest",
              },
              5: {
                exerciseName: "Seated Knee Tuck",
                imagePath: "/assets/exercises/decks/female_core_beg_seated_knee_tuck.webp",
                reps: 5,
                specialInstruction: "Sit, lean back on your hands, pull the knees to the chest",
              },
              6: {
                exerciseName: "Flutter Kick",
                imagePath: "/assets/exercises/decks/female_core_beg_flutter_kick.webp",
                reps: 6,
                specialInstruction:
                  "legs 10 cm off floor, small alternate kicks",
              },
              7: {
                exerciseName: "Flutter Kick",
                imagePath: "/assets/exercises/decks/female_core_beg_flutter_kick.webp",
                reps: 7,
                specialInstruction:
                  "legs 10 cm off floor, small alternate kicks",
              },
              8: {
                exerciseName: "Flutter Kick",
                imagePath: "/assets/exercises/decks/female_core_beg_flutter_kick.webp",
                reps: 8,
                specialInstruction:
                  "legs 10 cm off floor, small alternate kicks",
              },
              9: {
                exerciseName: "Flutter Kick",
                imagePath: "/assets/exercises/decks/female_core_beg_flutter_kick.webp",
                reps: 9,
                specialInstruction:
                  "legs 10 cm off floor, small alternate kicks",
              },
              10: {
                exerciseName: "Leg Raise",
                imagePath: "/assets/exercises/decks/female_core_beg_leg_raise.webp",
                reps: 10,
                specialInstruction:
                  "raise straight legs to 90 degrees, lower slowly",
              },
              11: {
                exerciseName: "Leg Raise",
                imagePath: "/assets/exercises/decks/female_core_beg_leg_raise.webp",
                reps: 11,
                specialInstruction:
                  "raise straight legs to 90 degrees, lower slowly",
              },
              12: {
                exerciseName: "Leg Raise",
                imagePath: "/assets/exercises/decks/female_core_beg_leg_raise.webp",
                reps: 12,
                specialInstruction:
                  "raise straight legs to 90 degrees, lower slowly",
              },
            },
            queen: {
              exerciseName: "Leg Raise Hold",
              imagePath: "/assets/exercises/decks/female_core_beg_leg_raise_hold.webp",
              isIsometric: true,
              holdSeconds: 20,
              specialInstruction:
                "raise legs to 45 degrees, hold 20 seconds",
            },
            defaultImagePath: "/assets/exercises/knee tuck.webp",
          },
        },
        joker: {
          exerciseName: "Core Finisher",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 30, exerciseName: "Plank", imagePath: "/assets/exercises/decks/female_core_beg_plank.webp" },
            { reps: 10, exerciseName: "Bicycle Crunch", imagePath: "/assets/exercises/decks/female_core_beg_bicycle_crunch.webp" },
            { reps: 10, exerciseName: "Dead Bug", imagePath: "/assets/exercises/decks/female_core_beg_dead_bug.webp" },
            { reps: 10, exerciseName: "Leg Raise", imagePath: "/assets/exercises/decks/female_core_beg_leg_raise.webp" },
          ],
        },
        jokerCount: 2,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Advanced: {
      male: {
        suits: {
          // Spades — Side plank holds (Side Plank / Queen=Side Plank Hold)
          // Trainer report: Side Plank ran 2 to 12.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/male_core_adv_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 8,
              },
              3: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/male_core_adv_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 12,
              },
              4: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/male_core_adv_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 16,
              },
              5: {
                exerciseName: "Side Plank",
                imagePath: "/assets/exercises/decks/male_core_adv_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 20,
              },
              6: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 18,
              },
              7: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 21,
              },
              8: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 24,
              },
              9: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 27,
              },
              10: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Side Plank Hold",
              imagePath: "/assets/exercises/decks/male_core_adv_side_plank.webp",
              isIsometric: true,
              holdSeconds: 50,
              eachSide: true,
              specialInstruction:
                "Side Plank Hold - 50 seconds each side, hips high",
            },
            defaultImagePath: "/assets/exercises/plank.webp",
          },
          // Hearts — Repetition core (Bicycle Crunch / V-up / Queen=V-up)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
              3: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
              4: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
              5: {
                exerciseName: "Bicycle Crunch",
                imagePath: "/assets/exercises/decks/male_core_beg_bicycle_crunch.webp",
                eachLeg: false,
                eachSide: true,
              },
              6: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/male_core_adv_bicycle_with_pause.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec pause each side",
              },
              7: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/male_core_adv_bicycle_with_pause.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec pause each side",
              },
              8: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/male_core_adv_bicycle_with_pause.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec pause each side",
              },
              9: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/male_core_adv_bicycle_with_pause.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "2 sec pause each side",
              },
              10: {
                exerciseName: "V-up",
                imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "V-up",
                imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "V-up",
                imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "V-up",
              imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
              reps: 20,
              specialInstruction:
                "V-up - 20 reps, touch hands to feet at the top",
            },
            defaultImagePath: "/assets/exercises/normal_squat.webp",
          },
          // Diamonds — Dynamic core (Mountain Climber / Russian Twist / Queen=Russian Twist)
          // Trainer report: Russian Twist ran 2 to 12.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              3: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              4: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              5: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              6: {
                exerciseName: "Decline Mountain Climber",
                imagePath: "/assets/exercises/male_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "Feet on a bench, knee to chest",
              },
              7: {
                exerciseName: "Decline Mountain Climber",
                imagePath: "/assets/exercises/male_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "Feet on a bench, knee to chest",
              },
              8: {
                exerciseName: "Decline Mountain Climber",
                imagePath: "/assets/exercises/male_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "Feet on a bench, knee to chest",
              },
              9: {
                exerciseName: "Decline Mountain Climber",
                imagePath: "/assets/exercises/male_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
                specialInstruction: "Feet on a bench, knee to chest",
              },
              10: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
              11: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
              12: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
            },
            queen: {
              exerciseName: "Russian Twist",
              imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
              reps: 30,
              eachSide: true,
              specialInstruction:
                "Russian Twist - 30 reps each side, feet off the floor",
            },
            defaultImagePath: "/assets/exercises/high_knee_march.webp",
          },
          // Clubs — Back/extension holds (Superman Hold / Pike Hold / Queen=Pike Hold)
          // Trainer report: Pike Hold is a shoulder hold, not core.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              3: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              4: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              5: {
                exerciseName: "Superman Hold",
                imagePath: "/assets/exercises/decks/male_ub_beg_superman_hold.webp",
                eachLeg: false,
                specialInstruction: "2 sec hold per rep",
              },
              6: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 10,
              },
              11: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 11,
              },
              12: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 12,
              },
            },
            queen: {
              exerciseName: "Hanging Knee Raise",
              imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
              eachLeg: false,
              reps: 12,
              specialInstruction: "No swing, 2 sec down",
            },
            defaultImagePath: "/assets/exercises/superman hold.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/decks/male_core_adv_img_oidcs6oidcs6oidc.webp",
          comboList: [
            { reps: 25, exerciseName: "Bicycle Crunch", imagePath: "/assets/exercises/decks/male_core_adv_bicycle_crunch.webp", eachLeg: false },
            { reps: 12, exerciseName: "V-up", imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp", eachLeg: false },
            { reps: 40, exerciseName: "Mountain Climber", imagePath: "/assets/exercises/decks/male_mountain_climber.webp", eachLeg: true },
            { reps: 30, exerciseName: "Russian Twist", imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp", eachLeg: false },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/plank.webp",
        kingImagePath: "/assets/exercises/pike hold.webp",
      } as DeckExerciseConfig,
      // Female Core Advanced deck — mirrors Core.Beginner.female shape.
      // Identity: name 'Core — Advanced (Women)', subtitle 'Hollow body, hanging
      // core and dynamic stability', equipment 'Pull-up bar (Clubs suit).
      // Otherwise none.'. 4 suits: Spades=Hollow Body Progression,
      // Hearts=Rotational Core, Diamonds=Dynamic Plank, Clubs=Hanging Core.
      female: {
        suits: {
          // Spades — Hollow Body Progression
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_hold.webp",
                isIsometric: true,
                holdSeconds: 20,
              },
              3: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_hold.webp",
                isIsometric: true,
                holdSeconds: 25,
              },
              4: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_hold.webp",
                isIsometric: true,
                holdSeconds: 30,
              },
              5: {
                exerciseName: "Hollow Body Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_hold.webp",
                isIsometric: true,
                holdSeconds: 35,
              },
              6: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_rock.webp",
                reps: 10,
                specialInstruction:
                  "rock body back and forth, arms and legs extended",
              },
              7: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_rock.webp",
                reps: 12,
                specialInstruction:
                  "rock body back and forth, arms and legs extended",
              },
              8: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_rock.webp",
                reps: 14,
                specialInstruction:
                  "rock body back and forth, arms and legs extended",
              },
              9: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_rock.webp",
                reps: 16,
                specialInstruction:
                  "rock body back and forth, arms and legs extended",
              },
              10: {
                exerciseName: "V-Up",
                imagePath: "/assets/exercises/decks/female_core_adv_v_up.webp",
                reps: 10,
                specialInstruction: "touch hands to feet at the top",
              },
              11: {
                exerciseName: "V-Up",
                imagePath: "/assets/exercises/decks/female_core_adv_v_up.webp",
                reps: 12,
                specialInstruction: "touch hands to feet at the top",
              },
              12: {
                exerciseName: "V-Up",
                imagePath: "/assets/exercises/decks/female_core_adv_v_up.webp",
                reps: 14,
                specialInstruction: "touch hands to feet at the top",
              },
            },
            queen: {
              exerciseName: "Hollow Body Hold",
              imagePath: "/assets/exercises/decks/female_core_adv_hollow_body_hold.webp",
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction:
                "Hollow Body Hold 30 sec, maximum effort.",
            },
            defaultImagePath: "/assets/exercises/hollow body hold.webp",
          },
          // Hearts — Rotational Core
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/female_core_adv_russian_twist.webp",
                reps: 10,
                eachSide: true,
                specialInstruction: "Reps per side",
              },
              3: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/female_core_adv_russian_twist.webp",
                reps: 12,
                eachSide: true,
                specialInstruction: "Reps per side",
              },
              4: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/female_core_adv_russian_twist.webp",
                reps: 14,
                eachSide: true,
                specialInstruction: "Reps per side",
              },
              5: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/female_core_adv_russian_twist.webp",
                reps: 16,
                eachSide: true,
                specialInstruction: "Reps per side",
              },
              6: {
                exerciseName: "Cross-Body Crunch",
                imagePath: "/assets/exercises/decks/female_core_adv_cross_body_crunch.webp",
                reps: 12,
                eachSide: true,
                specialInstruction: "elbow to opposite knee",
              },
              7: {
                exerciseName: "Cross-Body Crunch",
                imagePath: "/assets/exercises/decks/female_core_adv_cross_body_crunch.webp",
                reps: 14,
                eachSide: true,
                specialInstruction: "elbow to opposite knee",
              },
              8: {
                exerciseName: "Cross-Body Crunch",
                imagePath: "/assets/exercises/decks/female_core_adv_cross_body_crunch.webp",
                reps: 16,
                eachSide: true,
                specialInstruction: "elbow to opposite knee",
              },
              9: {
                exerciseName: "Cross-Body Crunch",
                imagePath: "/assets/exercises/decks/female_core_adv_cross_body_crunch.webp",
                reps: 18,
                eachSide: true,
                specialInstruction: "elbow to opposite knee",
              },
              10: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/decks/female_core_adv_bicycle_crunch_with_pause.webp",
                reps: 14,
                eachSide: true,
                specialInstruction: "2 sec pause at the top, each side",
              },
              11: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/decks/female_core_adv_bicycle_crunch_with_pause.webp",
                reps: 16,
                eachSide: true,
                specialInstruction: "2 sec pause at the top, each side",
              },
              12: {
                exerciseName: "Bicycle with Pause",
                imagePath: "/assets/exercises/decks/female_core_adv_bicycle_crunch_with_pause.webp",
                reps: 18,
                eachSide: true,
                specialInstruction: "2 sec pause at the top, each side",
              },
            },
            queen: {
              exerciseName: "Russian Twist",
              imagePath: "/assets/exercises/decks/female_core_adv_russian_twist.webp",
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction:
                "Russian Twist 30 sec, max reps with 2-sec pause per side.",
            },
            defaultImagePath: "/assets/exercises/russian twist.webp",
          },
          // Diamonds — Dynamic Plank
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                reps: 20,
                eachLeg: true,
                specialInstruction: "drive knees to chest",
              },
              3: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                reps: 24,
                eachLeg: true,
                specialInstruction: "drive knees to chest",
              },
              4: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                reps: 28,
                eachLeg: true,
                specialInstruction: "drive knees to chest",
              },
              5: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                reps: 32,
                eachLeg: true,
                specialInstruction: "drive knees to chest",
              },
              6: {
                exerciseName: "Spider-Man Plank",
                imagePath: "/assets/exercises/decks/female_core_adv_spider_man_plank.webp",
                reps: 10,
                eachSide: true,
                specialInstruction: "knee to elbow, each side",
              },
              7: {
                exerciseName: "Spider-Man Plank",
                imagePath: "/assets/exercises/decks/female_core_adv_spider_man_plank.webp",
                reps: 12,
                eachSide: true,
                specialInstruction: "knee to elbow, each side",
              },
              8: {
                exerciseName: "Spider-Man Plank",
                imagePath: "/assets/exercises/decks/female_core_adv_spider_man_plank.webp",
                reps: 14,
                eachSide: true,
                specialInstruction: "knee to elbow, each side",
              },
              9: {
                exerciseName: "Spider-Man Plank",
                imagePath: "/assets/exercises/decks/female_core_adv_spider_man_plank.webp",
                reps: 16,
                eachSide: true,
                specialInstruction: "knee to elbow, each side",
              },
              10: {
                exerciseName: "Plank to Downward Dog",
                imagePath: "/assets/exercises/decks/female_core_adv_plank_to_downward_dog.webp",
                reps: 10,
                specialInstruction: "pike hips high, return to plank",
              },
              11: {
                exerciseName: "Plank to Downward Dog",
                imagePath: "/assets/exercises/decks/female_core_adv_plank_to_downward_dog.webp",
                reps: 12,
                specialInstruction: "pike hips high, return to plank",
              },
              12: {
                exerciseName: "Plank to Downward Dog",
                imagePath: "/assets/exercises/decks/female_core_adv_plank_to_downward_dog.webp",
                reps: 14,
                specialInstruction: "pike hips high, return to plank",
              },
            },
            queen: {
              exerciseName: "Mountain Climber",
              imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction:
                "Mountain Climber 30 sec, max reps.",
            },
            defaultImagePath: "/assets/exercises/mountain climber.webp",
          },
          // Clubs — Hanging Core (pull-up bar)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_knee_raise.webp",
                reps: 6,
                specialInstruction: "knees to chest, lower controlled",
              },
              3: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_knee_raise.webp",
                reps: 8,
                specialInstruction: "knees to chest, lower controlled",
              },
              4: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_knee_raise.webp",
                reps: 10,
                specialInstruction: "knees to chest, lower controlled",
              },
              5: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_knee_raise.webp",
                reps: 12,
                specialInstruction: "knees to chest, lower controlled",
              },
              6: {
                exerciseName: "Hanging Oblique Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_oblique_raise.webp",
                reps: 8,
                eachSide: true,
                specialInstruction: "knees to side, each side",
              },
              7: {
                exerciseName: "Hanging Oblique Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_oblique_raise.webp",
                reps: 10,
                eachSide: true,
                specialInstruction: "knees to side, each side",
              },
              8: {
                exerciseName: "Hanging Oblique Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_oblique_raise.webp",
                reps: 12,
                eachSide: true,
                specialInstruction: "knees to side, each side",
              },
              9: {
                exerciseName: "Hanging Oblique Raise",
                imagePath: "/assets/exercises/decks/female_core_adv_hanging_oblique_raise.webp",
                reps: 14,
                eachSide: true,
                specialInstruction: "knees to side, each side",
              },
              10: {
                exerciseName: "L-Sit Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_l_sit.webp",
                isIsometric: true,
                holdSeconds: 10,
              },
              11: {
                exerciseName: "L-Sit Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_l_sit.webp",
                isIsometric: true,
                holdSeconds: 11,
              },
              12: {
                exerciseName: "L-Sit Hold",
                imagePath: "/assets/exercises/decks/female_core_adv_l_sit.webp",
                isIsometric: true,
                holdSeconds: 12,
              },
            },
            queen: {
              exerciseName: "Toes to Bar",
              imagePath: "/assets/exercises/decks/female_core_adv_toes_to_bar.webp",
              reps: 5,
              specialInstruction:
                "Toes to Bar, straight legs touch bar each rep. 5 reps.",
            },
            defaultImagePath: "/assets/exercises/hanging knee raise.webp",
          },
        },
        joker: {
          exerciseName: "Combo Finisher",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 10, exerciseName: "V-Up", imagePath: "/assets/exercises/decks/female_core_adv_v_up.webp" },
            { reps: 10, exerciseName: "Bicycle with Pause", imagePath: "/assets/exercises/decks/female_core_adv_bicycle_crunch_with_pause.webp" },
            { reps: 10, exerciseName: "Mountain Climber", imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp" },
            { reps: 5, exerciseName: "Hanging Knee Raise", imagePath: "/assets/exercises/decks/female_core_adv_hanging_knee_raise.webp" },
          ],
        },
        jokerCount: 2,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Pro: {
      male: {
        suits: {
          // Spades — Plank-to-pushup holds (Plank to Push-up / Queen=Plank to Push-up)
          // Trainer report: Spades and Hearts were the same suit.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Hollow Hold",
                imagePath: "/assets/exercises/decks/male_core_pro_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 8,
              },
              3: {
                exerciseName: "Hollow Hold",
                imagePath: "/assets/exercises/decks/male_core_pro_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 12,
              },
              4: {
                exerciseName: "Hollow Hold",
                imagePath: "/assets/exercises/decks/male_core_pro_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 16,
              },
              5: {
                exerciseName: "Hollow Hold",
                imagePath: "/assets/exercises/decks/male_core_pro_hollow_body_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
              },
              6: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Hollow Body Rock",
                imagePath: "/assets/exercises/male_core_adv_hollow_body_rock.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "V-up",
                imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "V-up",
                imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "V-up",
                imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Plank to Push-up",
              imagePath: "/assets/exercises/decks/male_core_pro_plank_to_push_up.webp",
              reps: 25,
              specialInstruction:
                "Plank to Push-up - 25 reps, lower under control each rep",
            },
            defaultImagePath: "/assets/exercises/plank.webp",
          },
          // Hearts — Hollow hold & V-up (Hollow Hold / V-up / Queen=Hollow Hold)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Hanging Knee Raise",
                imagePath: "/assets/exercises/male_core_adv_hanging_knee_raise.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Toes to Bar",
                imagePath: "/assets/exercises/male_core_pro_toes_to_bar.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Toes to Bar",
                imagePath: "/assets/exercises/male_core_pro_toes_to_bar.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Toes to Bar",
                imagePath: "/assets/exercises/male_core_pro_toes_to_bar.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Toes to Bar",
                imagePath: "/assets/exercises/male_core_pro_toes_to_bar.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Windshield Wipers",
                imagePath: "/assets/exercises/male_core_pro_windshield_wipers.webp",
                eachLeg: false,
                eachSide: true,
              },
              11: {
                exerciseName: "Windshield Wipers",
                imagePath: "/assets/exercises/male_core_pro_windshield_wipers.webp",
                eachLeg: false,
                eachSide: true,
              },
              12: {
                exerciseName: "Windshield Wipers",
                imagePath: "/assets/exercises/male_core_pro_windshield_wipers.webp",
                eachLeg: false,
                eachSide: true,
              },
            },
            queen: {
              exerciseName: "Toes to Bar",
              imagePath: "/assets/exercises/male_core_pro_toes_to_bar.webp",
              eachLeg: false,
              reps: 12,
              specialInstruction: "Straight legs, no swing",
            },
            defaultImagePath: "/assets/exercises/normal_squat.webp",
          },
          // Diamonds — Dynamic core (Russian Twist / Mountain Climber / Queen=Russian Twist)
          // Trainer report: Russian Twist ran 2 to 12.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              3: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              4: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              5: {
                exerciseName: "Russian Twist",
                imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
                eachLeg: false,
                eachSide: true,
              },
              6: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
              7: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
              8: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
              9: {
                exerciseName: "Side Plank Hip Dip",
                imagePath: "/assets/exercises/male_core_pro_side_plank_hip_dip.webp",
                eachLeg: false,
                eachSide: true,
              },
              10: {
                exerciseName: "Star Side Plank",
                imagePath: "/assets/exercises/male_core_pro_star_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 20,
              },
              11: {
                exerciseName: "Star Side Plank",
                imagePath: "/assets/exercises/male_core_pro_star_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 22,
              },
              12: {
                exerciseName: "Star Side Plank",
                imagePath: "/assets/exercises/male_core_pro_star_side_plank.webp",
                eachLeg: false,
                eachSide: true,
                isIsometric: true,
                holdSeconds: 24,
              },
            },
            queen: {
              exerciseName: "Russian Twist",
              imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp",
              reps: 40,
              eachSide: true,
              specialInstruction:
                "Russian Twist - 40 reps each side, feet off the floor, weighted if possible",
            },
            defaultImagePath: "/assets/exercises/high_knee_march.webp",
          },
          // Clubs — Pike hold (Pike Hold / Queen=Pike Hold)
          // Trainer report: Pike Hold 2-12 was a shoulder hold, not core.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/male_core_pro_planche_lean.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 6,
              },
              3: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/male_core_pro_planche_lean.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 9,
              },
              4: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/male_core_pro_planche_lean.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 12,
              },
              5: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/male_core_pro_planche_lean.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 15,
              },
              6: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/male_core_pro_planche_lean.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 18,
              },
              7: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 14,
              },
              8: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 16,
              },
              9: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 18,
              },
              10: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 20,
              },
              11: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 22,
              },
              12: {
                exerciseName: "L-sit Hold",
                imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
                eachLeg: false,
                isIsometric: true,
                holdSeconds: 24,
              },
            },
            queen: {
              exerciseName: "L-sit Hold",
              imagePath: "/assets/exercises/decks/male_core_adv_l_sit_hold.webp",
              eachLeg: false,
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction: "Max effort, legs straight",
            },
            defaultImagePath: "/assets/exercises/pike hold.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 25, exerciseName: "Plank to Push-up", imagePath: "/assets/exercises/decks/male_core_pro_plank_to_push_up.webp", eachLeg: false },
            { reps: 20, exerciseName: "V-up", imagePath: "/assets/exercises/decks/male_core_adv_v_up.webp", eachLeg: false },
            { reps: 50, exerciseName: "Mountain Climber", imagePath: "/assets/exercises/decks/male_mountain_climber.webp", eachLeg: true },
            { reps: 40, exerciseName: "Russian Twist", imagePath: "/assets/exercises/decks/male_core_adv_russian_twist.webp", eachLeg: false },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/plank.webp",
        kingImagePath: "/assets/exercises/pike hold.webp",
      } as DeckExerciseConfig,
      female: {
        suits: {
          // Spades — Dragon Flag Progression (pull-up bar / floor)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Dragon Flag Negative",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag_negative.webp",
                reps: 3,
                specialInstruction: "5-second descent",
              },
              3: {
                exerciseName: "Dragon Flag Negative",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag_negative.webp",
                reps: 4,
                specialInstruction: "5-second descent",
              },
              4: {
                exerciseName: "Dragon Flag Negative",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag_negative.webp",
                reps: 5,
                specialInstruction: "5-second descent",
              },
              5: {
                exerciseName: "Dragon Flag Negative",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag_negative.webp",
                reps: 6,
                specialInstruction: "5-second descent",
              },
              6: {
                exerciseName: "Tuck Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_dragon_flag.webp",
                reps: 4,
                specialInstruction:
                  "knees tucked to chest, hold briefly at top",
              },
              7: {
                exerciseName: "Tuck Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_dragon_flag.webp",
                reps: 5,
                specialInstruction:
                  "knees tucked to chest, hold briefly at top",
              },
              8: {
                exerciseName: "Tuck Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_dragon_flag.webp",
                reps: 6,
                specialInstruction:
                  "knees tucked to chest, hold briefly at top",
              },
              9: {
                exerciseName: "Tuck Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_dragon_flag.webp",
                reps: 7,
                specialInstruction:
                  "knees tucked to chest, hold briefly at top",
              },
              10: {
                exerciseName: "Full Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag.webp",
                reps: 3,
                specialInstruction: "straight body, lower under control",
              },
              11: {
                exerciseName: "Full Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag.webp",
                reps: 4,
                specialInstruction: "straight body, lower under control",
              },
              12: {
                exerciseName: "Full Dragon Flag",
                imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag.webp",
                reps: 5,
                specialInstruction: "straight body, lower under control",
              },
            },
            queen: {
              exerciseName: "Full Dragon Flag",
              imagePath: "/assets/exercises/decks/female_core_pro_dragon_flag.webp",
              reps: 6,
              specialInstruction: "straight body, 3 seconds down",
            },
            defaultImagePath: "/assets/exercises/decks/female_core_pro_dragon_flag.webp",
          },
          // Hearts — Windshield Wipers (pull-up bar)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Windshield Wipers Tuck",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_tuck.webp",
                reps: 5,
                eachSide: true,
                specialInstruction:
                  "knees tucked, rotate side to side, each side",
              },
              3: {
                exerciseName: "Windshield Wipers Tuck",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_tuck.webp",
                reps: 6,
                eachSide: true,
                specialInstruction:
                  "knees tucked, rotate side to side, each side",
              },
              4: {
                exerciseName: "Windshield Wipers Tuck",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_tuck.webp",
                reps: 7,
                eachSide: true,
                specialInstruction:
                  "knees tucked, rotate side to side, each side",
              },
              5: {
                exerciseName: "Windshield Wipers Tuck",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_tuck.webp",
                reps: 8,
                eachSide: true,
                specialInstruction:
                  "knees tucked, rotate side to side, each side",
              },
              6: {
                exerciseName: "Windshield Wipers Straight",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_straight.webp",
                reps: 4,
                eachSide: true,
                specialInstruction:
                  "straight legs, rotate side to side, each side",
              },
              7: {
                exerciseName: "Windshield Wipers Straight",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_straight.webp",
                reps: 5,
                eachSide: true,
                specialInstruction:
                  "straight legs, rotate side to side, each side",
              },
              8: {
                exerciseName: "Windshield Wipers Straight",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_straight.webp",
                reps: 6,
                eachSide: true,
                specialInstruction:
                  "straight legs, rotate side to side, each side",
              },
              9: {
                exerciseName: "Windshield Wipers Straight",
                imagePath: "/assets/exercises/decks/female_core_pro_wipers_straight.webp",
                reps: 7,
                eachSide: true,
                specialInstruction:
                  "straight legs, rotate side to side, each side",
              },
              10: {
                exerciseName: "Full Toes to Bar",
                imagePath: "/assets/exercises/toes to bar.webp",
                reps: 5,
                specialInstruction: "straight legs touch the bar each rep",
              },
              11: {
                exerciseName: "Full Toes to Bar",
                imagePath: "/assets/exercises/toes to bar.webp",
                reps: 6,
                specialInstruction: "straight legs touch the bar each rep",
              },
              12: {
                exerciseName: "Full Toes to Bar",
                imagePath: "/assets/exercises/toes to bar.webp",
                reps: 7,
                specialInstruction: "straight legs touch the bar each rep",
              },
            },
            queen: {
              exerciseName: "Hanging L-hold",
              imagePath: "/assets/exercises/decks/female_core_pro_hanging_l_hold.webp",
              isIsometric: true,
              holdSeconds: 20,
              specialInstruction:
                "Hanging L-hold, 20 seconds, legs extended at 90°.",
            },
            defaultImagePath: "/assets/exercises/decks/female_core_pro_wipers_straight.webp",
          },
          // Diamonds — Planche Progression (floor)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/decks/female_core_pro_planche_lean.webp",
                isIsometric: true,
                holdSeconds: 15,
                specialInstruction: "lean shoulders forward over hands",
              },
              3: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/decks/female_core_pro_planche_lean.webp",
                isIsometric: true,
                holdSeconds: 20,
                specialInstruction: "lean shoulders forward over hands",
              },
              4: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/decks/female_core_pro_planche_lean.webp",
                isIsometric: true,
                holdSeconds: 25,
                specialInstruction: "lean shoulders forward over hands",
              },
              5: {
                exerciseName: "Planche Lean",
                imagePath: "/assets/exercises/decks/female_core_pro_planche_lean.webp",
                isIsometric: true,
                holdSeconds: 30,
                specialInstruction: "lean shoulders forward over hands",
              },
              6: {
                exerciseName: "Tuck Planche Hold",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_planche.webp",
                isIsometric: true,
                holdSeconds: 5,
              },
              7: {
                exerciseName: "Tuck Planche Hold",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_planche.webp",
                isIsometric: true,
                holdSeconds: 6,
              },
              8: {
                exerciseName: "Tuck Planche Hold",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_planche.webp",
                isIsometric: true,
                holdSeconds: 7,
              },
              9: {
                exerciseName: "Tuck Planche Hold",
                imagePath: "/assets/exercises/decks/female_core_pro_tuck_planche.webp",
                isIsometric: true,
                holdSeconds: 8,
              },
              10: {
                exerciseName: "Straddle Planche Attempt",
                imagePath: "/assets/exercises/decks/female_core_pro_straddle_planche.webp",
                isIsometric: true,
                holdSeconds: 3,
                specialInstruction: "straddle legs, brief hold attempts",
              },
              11: {
                exerciseName: "Straddle Planche Attempt",
                imagePath: "/assets/exercises/decks/female_core_pro_straddle_planche.webp",
                isIsometric: true,
                holdSeconds: 4,
                specialInstruction: "straddle legs, brief hold attempts",
              },
              12: {
                exerciseName: "Straddle Planche Attempt",
                imagePath: "/assets/exercises/decks/female_core_pro_straddle_planche.webp",
                isIsometric: true,
                holdSeconds: 5,
                specialInstruction: "straddle legs, brief hold attempts",
              },
            },
            queen: {
              exerciseName: "Hollow Body Planche Rock",
              imagePath: "/assets/exercises/decks/female_core_pro_planche_rock.webp",
              reps: 10,
              specialInstruction:
                "Hollow Body Planche Rock, 10 controlled rocks, maintain hollow body.",
            },
            defaultImagePath: "/assets/exercises/decks/female_core_pro_planche_lean.webp",
          },
          // Clubs — Side Plank & Human Flag (floor / post)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Side Plank with Hip Dip",
                imagePath: "/assets/exercises/decks/female_core_pro_side_plank_hip_dip.webp",
                reps: 8,
                eachSide: true,
                specialInstruction: "dip hips toward floor, each side",
              },
              3: {
                exerciseName: "Side Plank with Hip Dip",
                imagePath: "/assets/exercises/decks/female_core_pro_side_plank_hip_dip.webp",
                reps: 10,
                eachSide: true,
                specialInstruction: "dip hips toward floor, each side",
              },
              4: {
                exerciseName: "Side Plank with Hip Dip",
                imagePath: "/assets/exercises/decks/female_core_pro_side_plank_hip_dip.webp",
                reps: 12,
                eachSide: true,
                specialInstruction: "dip hips toward floor, each side",
              },
              5: {
                exerciseName: "Side Plank with Hip Dip",
                imagePath: "/assets/exercises/decks/female_core_pro_side_plank_hip_dip.webp",
                reps: 14,
                eachSide: true,
                specialInstruction: "dip hips toward floor, each side",
              },
              6: {
                exerciseName: "Copenhagen Plank",
                imagePath: "/assets/exercises/decks/female_core_pro_copenhagen_plank.webp",
                isIsometric: true,
                holdSeconds: 5,
                eachSide: true,
                specialInstruction: "Each side",
              },
              7: {
                exerciseName: "Copenhagen Plank",
                imagePath: "/assets/exercises/decks/female_core_pro_copenhagen_plank.webp",
                isIsometric: true,
                holdSeconds: 6,
                eachSide: true,
                specialInstruction: "Each side",
              },
              8: {
                exerciseName: "Copenhagen Plank",
                imagePath: "/assets/exercises/decks/female_core_pro_copenhagen_plank.webp",
                isIsometric: true,
                holdSeconds: 7,
                eachSide: true,
                specialInstruction: "Each side",
              },
              9: {
                exerciseName: "Copenhagen Plank",
                imagePath: "/assets/exercises/decks/female_core_pro_copenhagen_plank.webp",
                isIsometric: true,
                holdSeconds: 8,
                eachSide: true,
                specialInstruction: "Each side",
              },
              10: {
                exerciseName: "Human Flag Attempt",
                imagePath: "/assets/exercises/decks/female_core_pro_human_flag.webp",
                isIsometric: true,
                holdSeconds: 3,
                specialInstruction: "max effort, hold as long as possible",
              },
              11: {
                exerciseName: "Human Flag Attempt",
                imagePath: "/assets/exercises/decks/female_core_pro_human_flag.webp",
                isIsometric: true,
                holdSeconds: 4,
                specialInstruction: "max effort, hold as long as possible",
              },
              12: {
                exerciseName: "Human Flag Attempt",
                imagePath: "/assets/exercises/decks/female_core_pro_human_flag.webp",
                isIsometric: true,
                holdSeconds: 5,
                specialInstruction: "max effort, hold as long as possible",
              },
            },
            queen: {
              exerciseName: "Star Side Plank",
              imagePath: "/assets/exercises/decks/female_core_pro_star_side_plank.webp",
              reps: 5,
              eachSide: true,
              specialInstruction:
                "Star Side Plank, full side plank, raise top arm and leg simultaneously. 5 each side.",
            },
            defaultImagePath: "/assets/exercises/decks/female_core_pro_side_plank_hip_dip.webp",
          },
        },
        joker: {
          exerciseName: "Combo Finisher",
          imagePath: "/assets/exercises/combo finisher pro female.webp",
          comboList: [
            { reps: 3, exerciseName: "Full Dragon Flag" },
            { reps: 5, exerciseName: "Windshield Wipers Straight" },
            { reps: 10, exerciseName: "Planche Lean" },
            { reps: 5, exerciseName: "Copenhagen Plank", eachSide: true },
          ],
        },
        jokerCount: 2,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
  },
  FullBody: {
    // Full Body decks — compound bodyweight movements across all four suits.
    // Spades = push-up / burpee (upper + full), Hearts = lunge family (lower +
    // full, eachLeg), Diamonds = squat / jump power (lower power), Clubs =
    // step-up / crawl / inchworm / mountain climber (compound dynamic).
    // Difficulty scales Beginner → Advanced → Pro with harder variations and
    // higher reps. Female decks mirror the male structure with adjusted reps.
    Beginner: {
      male: {
        suits: {
          // Spades — Push-up family (Standard / Wide / Incline / Queen=Negative)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_inclined_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on elevated surface",
              },
              8: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Incline Push-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_inclined_push_up.webp",
                eachLeg: false,
                specialInstruction: "Hands on elevated surface",
              },
              11: {
                exerciseName: "Standard Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Wide Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_wide_push_up.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Push-up Negative",
              imagePath: "/assets/exercises/decks/male_ub_beg_negative_push_up.webp",
              reps: 6,
              specialInstruction:
                "Push-up Negative - 6 reps, 5-second descent each",
            },
            defaultImagePath: "/assets/exercises/normal push up.webp",
          },
          // Hearts — Lunge family (Forward / Reverse / Alternating / Queen=Slow)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Forward Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Reverse Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_reverse_lunge.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Slow Alternating Lunge",
              imagePath: "/assets/exercises/decks/male_lb_all_slow_lunge.webp",
              eachLeg: true,
              reps: 5,
              specialInstruction:
                "Slow Alternating Lunge - 5 reps per leg, 3-sec descent each",
            },
            defaultImagePath: "/assets/exercises/alternating_lunge.webp",
          },
          // Diamonds — Squat family (Normal / Sumo / Squat Hold / Queen=Wall Sit)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Normal Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Normal Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Normal Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Squat Hold",
                imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
                isIsometric: true,
                holdSeconds: 20,
                eachLeg: false,
                specialInstruction: "Hold bottom of squat for 20 seconds",
              },
              7: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Normal Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Squat Hold",
                imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
                isIsometric: true,
                holdSeconds: 20,
                eachLeg: false,
                specialInstruction: "Hold bottom of squat for 20 seconds",
              },
              10: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Normal Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Squat Hold",
                imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
                isIsometric: true,
                holdSeconds: 20,
                eachLeg: false,
                specialInstruction: "Hold bottom of squat for 20 seconds",
              },
            },
            queen: {
              exerciseName: "Wall Sit",
              imagePath: "/assets/exercises/decks/male_lb_all_untitled_design.webp",
              isIsometric: true,
              holdSeconds: 30,
              specialInstruction:
                "Knees at 90 degrees, back flat against the wall",
            },
            defaultImagePath: "/assets/exercises/normal_squat.webp",
          },
          // Clubs — Step-up family (Step-up / Calf Raise / High Knee March / Queen=Step-up Hold)
          // Trainer report: Full Body had no back work.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body at 45 degrees",
              },
              3: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body at 45 degrees",
              },
              4: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body at 45 degrees",
              },
              5: {
                exerciseName: "Incline Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body at 45 degrees",
              },
              6: {
                exerciseName: "Modified Burpee",
                imagePath: "/assets/exercises/male_fb_beg_modified_burpee.webp",
                eachLeg: false,
                specialInstruction: "Step back and in, no jump",
              },
              7: {
                exerciseName: "Modified Burpee",
                imagePath: "/assets/exercises/male_fb_beg_modified_burpee.webp",
                eachLeg: false,
                specialInstruction: "Step back and in, no jump",
              },
              8: {
                exerciseName: "Modified Burpee",
                imagePath: "/assets/exercises/male_fb_beg_modified_burpee.webp",
                eachLeg: false,
                specialInstruction: "Step back and in, no jump",
              },
              9: {
                exerciseName: "Modified Burpee",
                imagePath: "/assets/exercises/male_fb_beg_modified_burpee.webp",
                eachLeg: false,
                specialInstruction: "Step back and in, no jump",
              },
              10: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              11: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              12: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
            },
            queen: {
              exerciseName: "Inchworm",
              imagePath: "/assets/exercises/decks/male_fb_beg_inchworm.webp",
              eachLeg: false,
              reps: 8,
            },
            defaultImagePath: "/assets/exercises/step_up.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 8, exerciseName: "Standard Push-up", imagePath: "/assets/exercises/decks/male_ub_beg_normal_push_up.webp", eachLeg: false },
            { reps: 6, exerciseName: "Forward Lunge", imagePath: "/assets/exercises/decks/male_lb_all_front_lunge.webp", eachLeg: true },
            { reps: 10, exerciseName: "Normal Squat", imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp", eachLeg: false },
            { reps: 6, exerciseName: "Step-up", imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp", eachLeg: true },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
      female: {
        suits: {
          // Spades — Burpee family (Modified / Standard / Inchworm / Queen=Burpee Hold)
          // Trainer report: Standard Burpee on 2-5 was too hard for beginners.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/female_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/female_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/female_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/female_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Standard Burpee",
                imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Burpee Hold",
              imagePath: "/assets/exercises/decks/female_fb_beg_burpee_hold.webp",
              reps: 5,
              specialInstruction: "5 sec hold in plank · 5 reps",
            },
            defaultImagePath: "/assets/exercises/burpee.webp",
          },
          // Hearts — Cardio family (Jumping Jacks / High Knees / Box Step-Up / Queen=High Knees 30 sec)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Jumping Jacks",
                imagePath: "/assets/exercises/decks/female_fb_beg_jumping_jacks.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Jumping Jacks",
                imagePath: "/assets/exercises/decks/female_fb_beg_jumping_jacks.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jumping Jacks",
                imagePath: "/assets/exercises/decks/female_fb_beg_jumping_jacks.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Jumping Jacks",
                imagePath: "/assets/exercises/decks/female_fb_beg_jumping_jacks.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "High Knees",
                imagePath: "/assets/exercises/decks/female_fb_beg_high_knees.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "High Knees",
                imagePath: "/assets/exercises/decks/female_fb_beg_high_knees.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "High Knees",
                imagePath: "/assets/exercises/decks/female_fb_beg_high_knees.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "High Knees",
                imagePath: "/assets/exercises/decks/female_fb_beg_high_knees.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Box Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Box Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Box Step-Up",
                imagePath: "/assets/exercises/decks/female_lb_beg_step_up.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "High Knees",
              imagePath: "/assets/exercises/decks/female_fb_beg_high_knees.webp",
              holdSeconds: 30,
              specialInstruction: "30-second High Knees, max effort",
            },
            defaultImagePath: "/assets/exercises/high knees.webp",
          },
          // Diamonds — Crawling family (Bear Crawl / Crab Walk / Lateral Shuffle / Queen=Bear Crawl Sprint)
          // Trainer report: Bear Crawl ran 2 to 12.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              3: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              4: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              5: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              6: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              7: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              8: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              9: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              10: {
                exerciseName: "Bear Crawl Sprint",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl_sprint.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              11: {
                exerciseName: "Bear Crawl Sprint",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl_sprint.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              12: {
                exerciseName: "Bear Crawl Sprint",
                imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl_sprint.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
            },
            queen: {
              exerciseName: "Bear Crawl Sprint",
              imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl_sprint.webp",
              reps: 10,
              specialInstruction: "10 reps as fast as possible",
            },
            defaultImagePath: "/assets/exercises/bear crawl.webp",
          },
          // Clubs — Flow family (Squat to Stand / Lunge with Torso Twist / Push-Up to Down Dog / Queen=Squat Thrust)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Squat to Stand",
                imagePath: "/assets/exercises/decks/female_fb_beg_squat_to_stand.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Squat to Stand",
                imagePath: "/assets/exercises/decks/female_fb_beg_squat_to_stand.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Squat to Stand",
                imagePath: "/assets/exercises/decks/female_fb_beg_squat_to_stand.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Squat to Stand",
                imagePath: "/assets/exercises/decks/female_fb_beg_squat_to_stand.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Lunge with Torso Twist",
                imagePath: "/assets/exercises/decks/female_fb_beg_lunge_twist.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Lunge with Torso Twist",
                imagePath: "/assets/exercises/decks/female_fb_beg_lunge_twist.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Lunge with Torso Twist",
                imagePath: "/assets/exercises/decks/female_fb_beg_lunge_twist.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Lunge with Torso Twist",
                imagePath: "/assets/exercises/decks/female_fb_beg_lunge_twist.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Push-Up to Down Dog",
                imagePath: "/assets/exercises/decks/female_fb_beg_push_up_do_downward_dog.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Push-Up to Down Dog",
                imagePath: "/assets/exercises/decks/female_fb_beg_push_up_do_downward_dog.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Push-Up to Down Dog",
                imagePath: "/assets/exercises/decks/female_fb_beg_push_up_do_downward_dog.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Squat Thrust",
              imagePath: "/assets/exercises/decks/female_fb_beg_squat_thrust.webp",
              reps: 8,
              specialInstruction:
                "Drop to plank, jump back to squat, stand. No push-up.",
            },
            defaultImagePath: "/assets/exercises/squat to stand.webp",
          },
        },
        joker: {
          exerciseName: "Full Body Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 5, exerciseName: "Burpee", imagePath: "/assets/exercises/decks/female_fb_beg_burpee.webp" },
            { reps: 10, exerciseName: "High Knees", imagePath: "/assets/exercises/decks/female_fb_beg_high_knees.webp" },
            { reps: 5, exerciseName: "Bear Crawl", imagePath: "/assets/exercises/decks/female_fb_beg_bear_crawl.webp" },
            { reps: 5, exerciseName: "Push-Up to Down Dog", imagePath: "/assets/exercises/decks/female_fb_beg_push_up_do_downward_dog.webp" },
          ],
        },
        jokerCount: 2,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Advanced: {
      male: {
        suits: {
          // Spades — Burpee / Pike Push-up family (upper + full)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Shoulder Tap Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_shoulder_tap_puch_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Shoulder Tap Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_shoulder_tap_puch_up.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Burpee Broad Jump",
              imagePath: "/assets/exercises/decks/male_fb_burpee_broad_jump.webp",
              reps: 6,
              specialInstruction:
                "Burpee Broad Jump - 6 reps, explode forward on each jump",
            },
            defaultImagePath: "/assets/exercises/jump_squat.webp",
          },
          // Hearts — Alternating / Walking / Lunge with Knee Drive (lower + full, eachLeg)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Alternating Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_alternating_lunges.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Jumping Lunges",
              imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
              eachLeg: false,
              reps: 8,
              specialInstruction:
                "Jumping Lunges - 8 reps, switch legs in air each rep",
            },
            defaultImagePath: "/assets/exercises/alternating_lunge.webp",
          },
          // Diamonds — Jump Squat / power family (lower power)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Normal Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_normal_squat.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Squat Hold",
                imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
                isIsometric: true,
                holdSeconds: 30,
                eachLeg: false,
                specialInstruction: "Hold bottom of squat for 30 seconds",
              },
              8: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Sumo Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_sumo_squat.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Squat Hold",
                imagePath: "/assets/exercises/decks/male_lb_all_squat_hold.webp",
                isIsometric: true,
                holdSeconds: 30,
                eachLeg: false,
                specialInstruction: "Hold bottom of squat for 30 seconds",
              },
              12: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Sumo Jump Squat",
              imagePath: "/assets/exercises/decks/male_lb_all_sumo_jump_squat.webp",
              reps: 10,
              specialInstruction:
                "Sumo Jump Squat - 10 reps, wide stance, explode up",
            },
            defaultImagePath: "/assets/exercises/jump_squat.webp",
          },
          // Clubs — Bear Crawl / Mountain Climber / compound dynamic
          // Trainer report: Full Body had no back work.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/male_fb_beg_bear_crawil.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              3: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/male_fb_beg_bear_crawil.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              4: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/male_fb_beg_bear_crawil.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              5: {
                exerciseName: "Bear Crawl",
                imagePath: "/assets/exercises/decks/male_fb_beg_bear_crawil.webp",
                eachLeg: false,
                specialInstruction: "2 m forward + back = 1 rep",
              },
              6: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              7: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              8: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              9: {
                exerciseName: "Horizontal Row",
                imagePath: "/assets/exercises/decks/male_ub_beg_inverted_row.webp",
                eachLeg: false,
                specialInstruction: "Body parallel, low bar",
              },
              10: {
                exerciseName: "Step-up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Step-up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Step-up",
                imagePath: "/assets/exercises/decks/male_lb_all_step_up.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Cross-body Mountain Climber",
              imagePath: "/assets/exercises/decks/male_cross_body_mountain_climber.webp",
              reps: 12,
              specialInstruction:
                "Cross-body Mountain Climber - 12 reps, drive knee to opposite elbow",
            },
            defaultImagePath: "/assets/exercises/plank.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 8, exerciseName: "Burpee", imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp", eachLeg: false },
            { reps: 6, exerciseName: "Walking Lunge", imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp", eachLeg: true },
            { reps: 10, exerciseName: "Jump Squat", imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp", eachLeg: false },
            { reps: 10, exerciseName: "Mountain Climber", imagePath: "/assets/exercises/decks/male_mountain_climber.webp", eachLeg: false },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
      female: {
        suits: {
          // Spades — Burpee family (Plyometric / Single-Leg / Box Jump / Queen=Burpee Chin-up)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Single-Leg Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_one_leg_burpee.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Single-Leg Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_one_leg_burpee.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Single-Leg Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_one_leg_burpee.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Single-Leg Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_one_leg_burpee.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Burpee Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_box_jump.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Burpee Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_box_jump.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Burpee Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_box_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Burpee Chin-up",
              imagePath: "/assets/exercises/decks/female_fb_adv_burpee_with_pull_up_or_chin_up.webp",
              reps: 5,
              specialInstruction: "1 chin-up per burpee · 5 reps",
            },
            defaultImagePath: "/assets/exercises/plyo burpee.webp",
          },
          // Hearts — Jump family (Box Jump / Broad Jump / Tuck Jump / Queen=Box Jump to Squat Hold)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_box_jump.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_box_jump.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_box_jump.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Box Jump",
                imagePath: "/assets/exercises/decks/female_fb_adv_box_jump.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/female broad jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Box Jump to Squat Hold",
              imagePath: "/assets/exercises/decks/female_fb_adv_box_jump_to_squat_hold.webp",
              reps: 5,
              specialInstruction: "3 sec hold on landing · 5 reps",
            },
            defaultImagePath: "/assets/exercises/box jump.webp",
          },
          // Diamonds — Push-up family (Spider-Man / Archer / Decline+Climber / Queen=Diamond Push-up to Jump Squat)
          // Trainer report: one combo exercise from 2 to 12.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              7: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              8: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              9: {
                exerciseName: "Mountain Climber",
                imagePath: "/assets/exercises/decks/female_core_adv_mountain_climber.webp",
                eachLeg: false,
                eachSide: true,
              },
              10: {
                exerciseName: "Decline Push-up to Mountain Climber",
                imagePath: "/assets/exercises/decks/female_fb_adv_deline_push_up.webp",
                eachLeg: false,
                specialInstruction: "1 push-up + 4 climbers = 1 rep",
              },
              11: {
                exerciseName: "Decline Push-up to Mountain Climber",
                imagePath: "/assets/exercises/decks/female_fb_adv_deline_push_up.webp",
                eachLeg: false,
                specialInstruction: "1 push-up + 4 climbers = 1 rep",
              },
              12: {
                exerciseName: "Decline Push-up to Mountain Climber",
                imagePath: "/assets/exercises/decks/female_fb_adv_deline_push_up.webp",
                eachLeg: false,
                specialInstruction: "1 push-up + 4 climbers = 1 rep",
              },
            },
            queen: {
              exerciseName: "Diamond Push-up to Jump Squat",
              imagePath: "/assets/exercises/decks/female_fb_adv_diamond_push_up_to_jump_squat.webp",
              reps: 6,
              specialInstruction: "1 diamond push-up + 1 jump squat = 1 rep",
            },
            defaultImagePath: "/assets/exercises/spiderman push up.webp",
          },
          // Clubs — Jump Lunge family (Jump Lunge / Lateral / Jump Squat+Lunge / Queen=Non-stop Jump Lunge)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Lateral Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_lateral_jumping_lunges.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Jump Squat to Jump Lunge",
                imagePath: "/assets/exercises/decks/female_fb_adv_jump_squat_to_jump_lunge.webp",
                eachLeg: false,
                specialInstruction: "1 jump squat + 2 jump lunges = 1 rep",
              },
              11: {
                exerciseName: "Jump Squat to Jump Lunge",
                imagePath: "/assets/exercises/decks/female_fb_adv_jump_squat_to_jump_lunge.webp",
                eachLeg: false,
                specialInstruction: "1 jump squat + 2 jump lunges = 1 rep",
              },
              12: {
                exerciseName: "Jump Squat to Jump Lunge",
                imagePath: "/assets/exercises/decks/female_fb_adv_jump_squat_to_jump_lunge.webp",
                eachLeg: false,
                specialInstruction: "1 jump squat + 2 jump lunges = 1 rep",
              },
            },
            queen: {
              exerciseName: "Non-stop Jump Lunge",
              imagePath: "/assets/exercises/decks/female_lb_adv_continuous_swithcing_the_legs_every_jump.webp",
              holdSeconds: 30,
              specialInstruction: "30 sec, max reps",
            },
            defaultImagePath: "/assets/exercises/jump lunge.webp",
          },
        },
        joker: {
          exerciseName: "Full Body Combo",
          imagePath: "/assets/exercises/plyo burpee.webp",
          comboList: [
            { reps: 5, exerciseName: "Plyometric Burpee", imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp" },
            { reps: 5, exerciseName: "Box Jump", imagePath: "/assets/exercises/decks/female_fb_adv_box_jump.webp" },
            { reps: 5, exerciseName: "Decline Push-up", imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp" },
            { reps: 10, exerciseName: "Jump Lunge", imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp" },
          ],
        },
        jokerCount: 2,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
    Pro: {
      male: {
        suits: {
          // Spades — Burpee variations + Pike Push-up (hardest upper + full)
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Burpee Broad Jump",
                imagePath: "/assets/exercises/decks/male_fb_burpee_broad_jump.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Burpee Broad Jump",
                imagePath: "/assets/exercises/decks/male_fb_burpee_broad_jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Burpee Broad Jump",
                imagePath: "/assets/exercises/decks/male_fb_burpee_broad_jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Pike Push-up",
                imagePath: "/assets/exercises/decks/male_ub_beg_pike_push_up.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Burpee",
                imagePath: "/assets/exercises/decks/male_fb_beg_step_out_burpee.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Burpee Broad Jump",
                imagePath: "/assets/exercises/decks/male_fb_burpee_broad_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Man Maker",
              imagePath: "/assets/exercises/decks/male_fb_pro_man_maker.webp",
              reps: 5,
              specialInstruction:
                "Man Maker - 5 reps, burpee with a push-up and jump at top",
            },
            defaultImagePath: "/assets/exercises/jump_squat.webp",
          },
          // Hearts — Jumping Lunges / Lunge with Knee Drive Pro (lower + full, eachLeg)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Lunge with Knee Drive",
                imagePath: "/assets/exercises/decks/male_lb_all_lunge_with_knee_drive.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Jumping Lunges",
                imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Walking Lunge",
                imagePath: "/assets/exercises/decks/male_lb_all_walking_lunge.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Bulgarian Split Squat",
              imagePath: "/assets/exercises/decks/male_lb_all_bg_split_squat.webp",
              eachLeg: true,
              reps: 6,
              specialInstruction:
                "Bulgarian Split Squat - 6 reps per leg, rear foot elevated",
            },
            defaultImagePath: "/assets/exercises/jumping_lunges.webp",
          },
          // Diamonds — Tuck Jump / Broad Jump / Jump Squat (lower power, hardest)
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Jump Squat",
                imagePath: "/assets/exercises/decks/male_lb_all_jump_squat.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Broad Jump",
                imagePath: "/assets/exercises/decks/male_lb_all_broad_jump.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Lateral Bound",
              imagePath: "/assets/exercises/decks/male_lb_all_lateral_bound.webp",
              eachSide: true,
              reps: 6,
              specialInstruction:
                "Lateral Bound - 6 reps per side, explosive side-to-side jump",
            },
            defaultImagePath: "/assets/exercises/tuck_jump.webp",
          },
          // Clubs — Inchworm / Mountain Climber / Single-Leg Step-up (compound dynamic, hardest)
          // Trainer report: no pull in men's Full Body Pro.
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/male_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/male_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/male_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Inchworm",
                imagePath: "/assets/exercises/decks/male_fb_beg_inchworm.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Full hang to chin over the bar",
              },
              7: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Full hang to chin over the bar",
              },
              8: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Full hang to chin over the bar",
              },
              9: {
                exerciseName: "Pull-up",
                imagePath: "/assets/exercises/decks/male_ub_adv_normal_pull_up.webp",
                eachLeg: false,
                specialInstruction: "Full hang to chin over the bar",
              },
              10: {
                exerciseName: "Single-Leg Step-up",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_step_up.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Single-Leg Step-up",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_step_up.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Single-Leg Step-up",
                imagePath: "/assets/exercises/decks/male_lb_all_one_leg_step_up.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Cross-body Mountain Climber",
              imagePath: "/assets/exercises/decks/male_cross_body_mountain_climber.webp",
              reps: 12,
              specialInstruction:
                "Cross-body Mountain Climber - 15 reps, drive knee to opposite elbow",
            },
            defaultImagePath: "/assets/exercises/pike hold.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 6, exerciseName: "Burpee Broad Jump", imagePath: "/assets/exercises/decks/male_fb_burpee_broad_jump.webp", eachLeg: false },
            { reps: 6, exerciseName: "Jumping Lunges", imagePath: "/assets/exercises/decks/male_lb_all_jumping_lunges.webp", eachLeg: false },
            { reps: 8, exerciseName: "Tuck Jump", imagePath: "/assets/exercises/decks/male_lb_all_tuck_jump.webp", eachLeg: false },
            { reps: 6, exerciseName: "Single-Leg Step-up", imagePath: "/assets/exercises/decks/male_lb_all_one_leg_step_up.webp", eachLeg: true },
          ],
        },
        jokerCount: 1,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
      female: {
        suits: {
          // Spades — Pull + Push Combo (Burpee Chin-up / Explosive Pull-up / Muscle-Up Attempt / Queen=Pull-up with Pause)
          // Trainer report: harder than the men's Pro; rebalanced.
          Spades: {
            cardMap: {
              2: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Plyometric Burpee",
                imagePath: "/assets/exercises/decks/female_fb_adv_plyo_burpee_where_when_you_are_on_ground.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Burpee Chin-up",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_with_pull_up_or_chin_up.webp",
                eachLeg: false,
                specialInstruction: "1 chin-up at the top of every burpee",
              },
              7: {
                exerciseName: "Burpee Chin-up",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_with_pull_up_or_chin_up.webp",
                eachLeg: false,
                specialInstruction: "1 chin-up at the top of every burpee",
              },
              8: {
                exerciseName: "Burpee Chin-up",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_with_pull_up_or_chin_up.webp",
                eachLeg: false,
                specialInstruction: "1 chin-up at the top of every burpee",
              },
              9: {
                exerciseName: "Burpee Chin-up",
                imagePath: "/assets/exercises/decks/female_fb_adv_burpee_with_pull_up_or_chin_up.webp",
                eachLeg: false,
                specialInstruction: "1 chin-up at the top of every burpee",
              },
              10: {
                exerciseName: "Muscle-Up Attempt",
                imagePath: "/assets/exercises/decks/female_fb_pro_muscle_up.webp",
                eachLeg: false,
              },
              11: {
                exerciseName: "Muscle-Up Attempt",
                imagePath: "/assets/exercises/decks/female_fb_pro_muscle_up.webp",
                eachLeg: false,
              },
              12: {
                exerciseName: "Muscle-Up Attempt",
                imagePath: "/assets/exercises/decks/female_fb_pro_muscle_up.webp",
                eachLeg: false,
              },
            },
            queen: {
              exerciseName: "Pull-up with Pause",
              imagePath: "/assets/exercises/decks/female_ub_adv_pull_with_pause.webp",
              reps: 6,
              specialInstruction: "2 sec hold at top",
            },
            defaultImagePath: "/assets/exercises/muscle up.webp",
          },
          // Hearts — Plyometric Push (Clapping / Plyo / Archer Plyo / Queen=Max Clapping Push-ups)
          Hearts: {
            cardMap: {
              2: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Jump Lunge",
                imagePath: "/assets/exercises/decks/female_lb_adv_jumping_lunge_5_per_leg.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              7: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              8: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              9: {
                exerciseName: "Tuck Jump",
                imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
                eachLeg: false,
              },
              10: {
                exerciseName: "Jump Squat to Jump Lunge",
                imagePath: "/assets/exercises/decks/female_fb_adv_jump_squat_to_jump_lunge.webp",
                eachLeg: false,
                specialInstruction: "1 jump squat + 2 jump lunges = 1 rep",
              },
              11: {
                exerciseName: "Jump Squat to Jump Lunge",
                imagePath: "/assets/exercises/decks/female_fb_adv_jump_squat_to_jump_lunge.webp",
                eachLeg: false,
                specialInstruction: "1 jump squat + 2 jump lunges = 1 rep",
              },
              12: {
                exerciseName: "Jump Squat to Jump Lunge",
                imagePath: "/assets/exercises/decks/female_fb_adv_jump_squat_to_jump_lunge.webp",
                eachLeg: false,
                specialInstruction: "1 jump squat + 2 jump lunges = 1 rep",
              },
            },
            queen: {
              exerciseName: "Tuck Jump",
              imagePath: "/assets/exercises/decks/female_lb_pro_tuck_jump.webp",
              eachLeg: false,
              reps: 12,
            },
            defaultImagePath: "/assets/exercises/clapping push up.webp",
          },
          // Diamonds — Pistol Complex (Pistol Squat / Pistol to Jump / Pistol Burpee / Queen=Pistol Complex)
          // Trainer report: Pistol Squat ran 2 to 12.
          Diamonds: {
            cardMap: {
              2: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              3: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              4: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              5: {
                exerciseName: "Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_bulgarian_split_squat.webp",
                eachLeg: true,
              },
              6: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              7: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              8: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              9: {
                exerciseName: "Bulgarian Split Squat",
                imagePath: "/assets/exercises/decks/female_lb_adv_elevated_bg_split_squat.webp",
                eachLeg: true,
              },
              10: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp",
                eachLeg: true,
              },
              11: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp",
                eachLeg: true,
              },
              12: {
                exerciseName: "Pistol Squat",
                imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp",
                eachLeg: true,
              },
            },
            queen: {
              exerciseName: "Pistol Complex",
              imagePath: "/assets/exercises/decks/female_fb_pro_complex_pistol_squat_the_effort_is_impor.webp",
              eachSide: true,
              reps: 3,
              specialInstruction:
                "3 pistol squats + 3 jump squats each side without rest",
            },
            defaultImagePath: "/assets/exercises/pistol squat.webp",
          },
          // Clubs — Handstand + Elite Push (HSPU Negative / HSPU / Typewriter / Queen=Freestanding Handstand Attempt)
          Clubs: {
            cardMap: {
              2: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              3: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              4: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              5: {
                exerciseName: "Decline Push-up",
                imagePath: "/assets/exercises/decks/female_ub_adv_decline_push_up.webp",
                eachLeg: false,
              },
              6: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
              7: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
              8: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
              9: {
                exerciseName: "Pike Push-up Elevated",
                imagePath: "/assets/exercises/decks/female_ub_adv_pike_push_up_elevated.webp",
                eachLeg: false,
                specialInstruction: "Feet elevated on a low surface",
              },
              10: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_fb_pro_wall_handstand_negative.webp",
                eachLeg: false,
                specialInstruction: "5 sec down against a wall",
              },
              11: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_fb_pro_wall_handstand_negative.webp",
                eachLeg: false,
                specialInstruction: "5 sec down against a wall",
              },
              12: {
                exerciseName: "Handstand Push-up Negative",
                imagePath: "/assets/exercises/decks/female_fb_pro_wall_handstand_negative.webp",
                eachLeg: false,
                specialInstruction: "5 sec down against a wall",
              },
            },
            queen: {
              exerciseName: "Wall Handstand Hold",
              imagePath: "/assets/exercises/decks/female_ub_pro_wall_handstand_hold.webp",
              eachLeg: false,
              isIsometric: true,
              holdSeconds: 30,
            },
            defaultImagePath: "/assets/exercises/handstand push up.webp",
          },
        },
        joker: {
          exerciseName: "Joker Combo",
          imagePath: "/assets/exercises/mbw_logo.webp",
          comboList: [
            { reps: 3, exerciseName: "Muscle-Up Attempt", imagePath: "/assets/exercises/decks/female_fb_pro_muscle_up.webp", eachLeg: false },
            { reps: 3, exerciseName: "Clapping Push-up", imagePath: "/assets/exercises/decks/female_fb_pro_clapping_push_up.webp", eachLeg: false },
            { reps: 3, exerciseName: "Pistol Squat", imagePath: "/assets/exercises/decks/female_lb_pro_pistol_squat.webp", eachLeg: true },
            { reps: 3, exerciseName: "Handstand Push-up", imagePath: "/assets/exercises/decks/female_ub_adv_handstand_push_up.webp", eachLeg: false },
          ],
        },
        jokerCount: 2,
        aceImagePath: "/assets/exercises/Last excersie x2.webp",
        kingImagePath: "/assets/exercises/dividng by 2.webp",
      } as DeckExerciseConfig,
    },
  },
};

/**
 * Returns the 4 exercise names for each suit given category, difficulty and gender.
 * Returns null if the deck uses a rich DeckExerciseConfig instead of a simple tuple.
 */
export function getDeckExercises(
  category: DeckCategory,
  difficulty: DeckDifficulty,
  gender: WorkoutGender = "male",
): [string, string, string, string] | null {
  const entry = DECK_EXERCISES[category]?.[difficulty];
  if (!entry) return null;
  if (isRichConfig(entry)) return null; // rich config — no simple 4-tuple
  const simple = (entry as DeckExerciseSet)[gender];
  // Empty array (cleared deck) or rich config slipped through — no 4-tuple
  if (!Array.isArray(simple) || simple.length === 0) return null;
  return simple as [string, string, string, string];
}

/**
 * Returns the rich DeckExerciseConfig for decks that use per-card exercise mapping.
 * Returns null for simple DeckExerciseSet decks, or when the selected gender's
 * entry is empty (cleared deck, e.g. male Upper Body).
 */
export function getDeckExerciseConfig(
  category: DeckCategory,
  difficulty: DeckDifficulty,
  gender: WorkoutGender = "male",
): DeckExerciseConfig | null {
  const entry = DECK_EXERCISES[category]?.[difficulty];
  if (!entry || !isRichConfig(entry)) return null;
  const cfg = (entry as Record<string, DeckExerciseConfig | string[]>)[gender];
  // Empty array (cleared deck) is not a valid DeckExerciseConfig
  if (!cfg || Array.isArray(cfg)) return null;
  if (isDeckComingSoon(category, difficulty, gender)) return null;
  const key = `${category}:${difficulty}:${gender}`;
  let visible = VISIBLE_CONFIG_CACHE.get(key);
  if (visible === undefined) {
    visible = withoutHiddenExercises(cfg, gender);
    VISIBLE_CONFIG_CACHE.set(key, visible);
  }
  return visible;
}

const VISIBLE_CONFIG_CACHE = new Map<string, DeckExerciseConfig | null>();

/**
 * The deck minus exercises hidden until their picture exists
 * (data/hiddenExercises.ts). A hidden number card takes the next visible
 * exercise of the same suit (its reps still come from the card rank); a
 * hidden Queen takes another suit's visible Queen. The deck data itself is
 * never changed.
 */
function withoutHiddenExercises(
  cfg: DeckExerciseConfig,
  gender: WorkoutGender,
): DeckExerciseConfig | null {
  const hidden = (e?: { exerciseName?: string; substitute?: { exerciseName: string } }) =>
    !e ||
    isExerciseHidden(e.exerciseName, gender) ||
    isExerciseHidden(e.substitute?.exerciseName, gender);
  const visibleQueens = Object.values(cfg.suits)
    .map((s) => s.queen)
    .filter((q) => !hidden(q));
  const suits: Record<string, SuitConfig2> = {};
  let changed = false;
  // Every visible number-card exercise in the deck: fills a suit whose own
  // exercises are all hidden, so the deck stays a full 52 cards.
  const deckPool = Object.values(cfg.suits)
    .flatMap((s) => Object.values(s.cardMap))
    .filter((e) => !hidden(e));
  for (const [suit, s] of Object.entries(cfg.suits)) {
    const ranks = Object.keys(s.cardMap).map(Number);
    const ownPool = ranks.map((r) => s.cardMap[r]!).filter((e) => !hidden(e));
    const pool = ownPool.length > 0 ? ownPool : deckPool;
    if (pool.length === 0 && visibleQueens.length === 0) {
      changed = true;
      continue;
    }
    const cardMap: Record<number, SuitExerciseEntry> = {};
    let next = 0;
    for (const r of ranks) {
      const e = s.cardMap[r]!;
      if (!hidden(e)) cardMap[r] = e;
      else if (pool.length > 0) {
        cardMap[r] = pool[next++ % pool.length]!;
        changed = true;
      } else {
        changed = true;
      }
    }
    let queen = s.queen;
    if (hidden(queen)) {
      changed = true;
      // Stay in the suit's movement family: its hardest visible card, as a
      // 12-rep (or longer-hold) challenge. Borrowing another suit's Queen made
      // 3 of 4 Advanced Queens the same Wall Handstand Hold.
      const top = [...ranks].reverse().map((r) => s.cardMap[r]!).find((e) => !hidden(e));
      queen = top
        ? {
            ...top,
            reps: top.holdSeconds || top.isIsometric ? undefined : 12,
            holdSeconds: top.holdSeconds
              ? top.holdSeconds + 10
              : top.isIsometric
                ? 60
                : undefined,
          }
        : (visibleQueens[0] ?? { ...pool[0]!, reps: 10 });
    }
    if (Object.keys(cardMap).length === 0) continue;
    suits[suit] = { ...s, cardMap, queen };
  }
  if (Object.keys(suits).length === 0) return null;
  let joker = cfg.joker;
  if (joker?.comboList.some((step) => isExerciseHidden(step.exerciseName, gender))) {
    changed = true;
    const comboList = joker.comboList.filter(
      (step) => !isExerciseHidden(step.exerciseName, gender),
    );
    if (comboList.length > 0) joker = { ...joker, comboList };
  }
  return changed ? { ...cfg, suits, joker } : cfg;
}

/** Returns the deduplicated list of unique exercise names for a given deck/gender (for the exclude modal). */
export function getDeckExerciseList(
  category: DeckCategory,
  difficulty: DeckDifficulty,
  gender: WorkoutGender = "male",
): string[] {
  const config = getDeckExerciseConfig(category, difficulty, gender);
  if (config) {
    const names = new Set<string>();
    for (const suit of Object.values(config.suits)) {
      for (const entry of Object.values(suit.cardMap)) {
        names.add((entry as SuitExerciseEntry).exerciseName);
      }
      names.add(suit.queen.exerciseName);
    }
    if (config.joker) {
      names.add(config.joker.exerciseName);
    }
    return [...names];
  }
  const simple = getDeckExercises(category, difficulty, gender);
  return [...new Set(simple ?? [])];
}

/** Build a suit→exercise map from the 4 exercises for the chosen deck/gender. */
function buildSuitExerciseMap(
  category: DeckCategory,
  difficulty: DeckDifficulty,
  gender: WorkoutGender,
): Record<SuitKey, string> {
  const simple = getDeckExercises(category, difficulty, gender);
  const [hearts, spades, clubs, diamonds] = simple ?? [
    "Push-Up",
    "Pull-Up",
    "Row",
    "Dip",
  ];
  return {
    Hearts: hearts,
    Spades: spades,
    Clubs: clubs,
    Diamonds: diamonds,
  };
}

/**
 * Swaps a card's exercise for its bodyweight-friendly substitute when the
 * user doesn't own the equipment it calls for. Runs on an already
 * gender-resolved entry, so the substitute's imagePath just needs to be
 * authored correctly once per occurrence — no separate gender plumbing.
 */
function applySubstitution(
  entry: SuitExerciseEntry,
  equipment: EquipmentProfile,
): SuitExerciseEntry {
  if (!entry.requiresEquipment || !entry.substitute) return entry;
  if (equipment[entry.requiresEquipment]) return entry;
  // The substitute is the bodyweight stand-in — it doesn't actually use the
  // equipment, so requiresEquipment must be cleared along with the swap
  // (otherwise a substituted card would still be flagged as having used
  // gear the session never touched).
  return { ...entry, ...entry.substitute, requiresEquipment: undefined };
}

/**
 * Clamps a rep target into the 3-10 range every deck/difficulty now targets
 * — regular number cards previously used the raw card rank (2-12) as its
 * rep count, and Queen/Joker challenge cards ranged as high as 30-40 for
 * harder difficulties, which meant "how many reps" swung wildly session to
 * session instead of staying in a consistently doable range. `0` passes
 * through unclamped: it's the sentinel for "no fixed count" (an AMRAP-style
 * challenge card), not a real rep value, so clamping it to 3 would silently
 * turn an open-ended challenge into a fixed one.
 *
 * Deliberately NOT applied to the Ace (double)/King (half) modifier math in
 * store/workout.ts's advanceDeck() — those are meant to visibly deviate
 * from the base number as their whole "twist" mechanic; clamping Ace back
 * down to 10 would make it a no-op whenever the base card was already at
 * the ceiling.
 */
function clampReps(reps: number, max = 10): number {
  if (reps === 0) return 0;
  return Math.min(max, Math.max(3, reps));
}

/** Top rep count a number card can ask for. Beginner stops at 10; Advanced
 * and Pro go to 12 so the Jack and Queen-rank cards are harder than the 10. */
export function maxCardReps(difficulty: string): number {
  return difficulty === "Beginner" ? 10 : 12;
}

/** Very hard exercises: the card asks for at most this many reps; anyone
 * who can do more is told they can. */
const REP_CAPS: Record<string, number> = {
  "Handstand Push-up Negative": 3,
  "Handstand Push-up": 5,
};

/** Caps by exercise family, so a high card can't ask for elite volume. */
const REP_CAP_RULES: [RegExp, number][] = [
  [/one-arm push-up/i, 5],
  [/muscle-up/i, 5],
  [/shrimp squat/i, 6],
  [/pistol/i, 8],
];

/** Easy moves: a low card still asks for enough reps to count. */
const REP_MIN_RULES: [RegExp, number][] = [
  [/calf raise/i, 10],
  [/jumping jack/i, 10],
  [/high knees/i, 10],
];

export function repCapFor(name: string): number | undefined {
  return REP_CAPS[name] ?? REP_CAP_RULES.find(([re]) => re.test(name))?.[1];
}

function cardReps(name: string, reps: number, max = 10): number {
  const r = clampReps(reps, max);
  if (r === 0) return 0;
  const min = REP_MIN_RULES.find(([re]) => re.test(name))?.[1];
  const cap = repCapFor(name);
  return Math.min(Math.max(r, min ?? 0), cap ?? Number.POSITIVE_INFINITY);
}

/** One-sided exercises: always "each side", in every deck. */
const ONE_SIDED =
  /one-arm|lunge|side plank|single-leg|pistol|shrimp|curtsy|step-?up|bulgarian|\bbss\b|mountain climber|plank with shoulder tap|windshield|knee drive|doorframe row|wall shoulder tap|incline shoulder tap/i;

export function isOneSided(name: string): boolean {
  return ONE_SIDED.test(name) && !/ to /i.test(name);
}

/** Holds are timed, never counted ("Plank Hold: 3" meant 3 × 5 s). */
const HOLD_NAME =
  /\bhold\b|^plank$|side plank$|dead hang|wall sit|l-sit|planche lean/i;

/** Joker step amount for display: seconds for holds, a count otherwise. */
export function jokerStepAmount(step: {
  reps: number;
  exerciseName: string;
}): string {
  return HOLD_NAME.test(step.exerciseName) ? `${step.reps} s` : `${step.reps}×`;
}

/** A hold on a number card with no time of its own (Wall Handstand Hold) is
 * timed, not counted: 5 seconds per card value
 * (a 4 = 20 s, a 10 = 50 s). Freestanding handstand keeps its count-up. */
function cardHoldSeconds(
  entry: SuitExerciseEntry,
  rankNum: number,
  isQueen: boolean,
): number | undefined {
  if (entry.holdSeconds) return entry.holdSeconds;
  // "Each rep is a 5 sec hold": one timed hold instead of counted holds.
  const perRepHold = /each rep is a (\d+) sec hold/i.exec(
    entry.specialInstruction ?? "",
  );
  if (perRepHold)
    return (isQueen ? (entry.reps ?? 1) : rankNum) * Number(perRepHold[1]);
  if (isQueen) return undefined;
  if (!entry.isIsometric && !HOLD_NAME.test(entry.exerciseName)) return undefined;
  if (/freestanding/i.test(entry.exerciseName)) return undefined;
  // "2 sec hold per rep" cards are reps with a pause, unless the name says
  // Hold (Superman Hold): those are timed so one exercise has one unit.
  if (
    /per rep/i.test(entry.specialInstruction ?? "") &&
    !HOLD_NAME.test(entry.exerciseName)
  )
    return undefined;
  return rankNum * 5;
}

function buildFullDeck(
  suitExerciseMap: Record<SuitKey, string>,
  richConfig?: DeckExerciseConfig | null,
  deckCategory?: string,
  equipment: EquipmentProfile = {
    weightVest: false,
    resistanceBandLong: false,
    resistanceBandShort: false,
    rings: false,
  },
  maxReps = 10,
): LocalCard[] {
  const suits: SuitKey[] = ["Hearts", "Spades", "Clubs", "Diamonds"];
  const suitsWithAceKing: SuitKey[] = ["Hearts", "Spades"];
  const cards: LocalCard[] = [];

  for (const suit of suits) {
    for (const rank of RANKS) {
      const isAce = rank === "Ace";
      const isKing = rank === "King";
      if ((isAce || isKing) && !suitsWithAceKing.includes(suit)) continue;

      if (richConfig) {
        // Rich path: Queen gets special entry, numbers get per-card entry
        const suitCfg = richConfig.suits[suit];
        if (!suitCfg) continue;
        if (isAce || isKing) {
          cards.push({
            id: `${suit}-${rank}`,
            rank,
            suit,
            exerciseName: "",
            reps: 0,
            isJoker: false,
            isAce,
            isKing,
            imagePath: isAce
              ? richConfig.aceImagePath
              : richConfig.kingImagePath,
            deckCategory,
          });
          continue;
        }
        const rankNum = Number(rank);
        const isQueen = rank === "Queen";
        const rawEntry = isQueen
          ? suitCfg.queen
          : (suitCfg.cardMap[rankNum] ?? {
              exerciseName: "",
              imagePath: suitCfg.defaultImagePath,
              eachLeg: false,
            });
        const entry = applySubstitution(rawEntry, equipment);
        cards.push({
          id: `${suit}-${rank}`,
          rank,
          suit,
          exerciseName: entry.exerciseName,
          reps: cardReps(
            entry.exerciseName,
            isQueen ? (entry.reps ?? 0) : rankNum,
            maxReps,
          ),
          isJoker: false,
          isAce: false,
          isKing: false,
          eachLeg: entry.eachLeg,
          eachSide:
            entry.eachSide ||
            (!entry.eachLeg && isOneSided(entry.exerciseName)),
          holdSeconds: cardHoldSeconds(entry, rankNum, isQueen),
          specialInstruction: repCapFor(entry.exerciseName)
            ? [entry.specialInstruction, "More if you can"]
                .filter(Boolean)
                .join(" · ")
            : /each rep is a \d+ sec hold|sec hold per rep/i.test(
                  entry.specialInstruction ?? "",
                ) && HOLD_NAME.test(entry.exerciseName)
              ? undefined
              : entry.specialInstruction,
          imagePath: entry.imagePath,
          illustrationComingSoon: entry.illustrationComingSoon,
          deckCategory,
          // applySubstitution already swapped this out for the bodyweight
          // substitute when the equipment isn't owned, so a surviving
          // requiresEquipment here means the card actually needs it.
          requiresEquipment: entry.requiresEquipment,
        });
      } else {
        // Simple path
        const rankNum = isAce || isKing ? 0 : Number(rank);
        const exerciseName =
          isAce || isKing ? "" : (suitExerciseMap[suit] ?? "");
        cards.push({
          id: `${suit}-${rank}`,
          rank,
          suit,
          exerciseName,
          reps: clampReps(rankNum, maxReps),
          isJoker: false,
          isAce,
          isKing,
          deckCategory,
        });
      }
    }
  }

  // 2 Jokers
  for (let j = 0; j < 2; j++) {
    const challenge = randChallenge();
    const jokerName = richConfig?.joker?.exerciseName ?? "Dead Hang";
    const jokerImg = richConfig?.joker?.imagePath;
    // Same rules as the number cards; Beginner Jokers stay small (≤5 reps a move).
    const jokerCombo = richConfig?.joker?.comboList.map((s) => ({
      ...s,
      reps: HOLD_NAME.test(s.exerciseName)
        ? s.reps
        : Math.min(
            cardReps(s.exerciseName, s.reps, 99),
            maxReps === 10 ? 5 : 99,
          ),
      eachLeg: s.eachLeg || isOneSided(s.exerciseName),
    }));
    cards.push({
      id: `Joker-${j}`,
      rank: "Joker",
      suit: "Joker",
      exerciseName: jokerName,
      reps: clampReps(30),
      isJoker: true,
      isAce: false,
      isKing: false,
      challenge,
      imagePath: jokerImg,
      jokerComboList: jokerCombo,
      deckCategory,
    });
  }

  return cards;
}

function fisherYatesShuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

export function cardCountToNumber(cc: CardCount): number {
  if (cc === CardCount.Ten) return 10;
  if (cc === CardCount.Twenty) return 20;
  // The full deck: 44 numbered + Queens, 2 Aces, 2 Kings, 2 Jokers.
  return 50;
}

/**
 * Returns the effective exercise name of a single card in a deck, for exact
 * -name dedup. Ace/King inherit the name of the nearest preceding
 * non-modifier card (mirroring how their reps are resolved), matching
 * getCardMovementCategory's inheritance rule below.
 */
function getCardExerciseName(
  card: LocalCard,
  index: number,
  deck: LocalCard[],
): string {
  if (card.isAce || card.isKing) {
    for (let j = index - 1; j >= 0; j--) {
      const prev = deck[j]!;
      if (!prev.isAce && !prev.isKing) return prev.exerciseName;
    }
    return "";
  }
  return card.exerciseName;
}

/**
 * Ensures no two cards within a 2-card lookback share the same exact
 * exercise name (e.g. "Push-Up" can't reappear at i and i+2 either).
 * Delegates to reorderNoConsecutiveCategories — same collision/backoff
 * machinery as the movement-category pass below, just keyed on exercise
 * name instead of category.
 */
function ensureNoConsecutiveExercises(deck: LocalCard[]): LocalCard[] {
  return reorderNoConsecutiveCategories(
    deck,
    getCardExerciseName,
    (c) => c.isAce || c.isKing,
  );
}

// ─── Movement Category System ─────────────────────────────────────────────────

/**
 * The five movement categories every exercise maps to exactly one of.
 */
export type MovementCategory = "Push" | "Pull" | "Dip" | "Core" | "Legs";

/**
 * Maps an exercise name to one of the five movement categories using
 * keyword matching. Order matters: more specific phrases (e.g. "leg raise"
 * → Core, "pike" → Push) are checked before broad keywords (e.g. "leg" → Legs)
 * so that edge cases like "Pike Hold" (a shoulder/push exercise) and
 * "Leg Raise" (a core exercise) classify correctly.
 */
export function getMovementCategory(exerciseName: string): MovementCategory {
  const name = (exerciseName ?? "").toLowerCase();

  // Push — any push-up variant, pike (shoulder), handstand, shoulder tap.
  // Checked first so "Plank to Push-up" and "Pike Hold" land here, not Core.
  if (
    name.includes("push-up") ||
    name.includes("pushup") ||
    name.includes("push up") ||
    name.includes("pike") ||
    name.includes("handstand") ||
    name.includes("shoulder tap") ||
    name.includes("dive bomber")
  ) {
    return "Push";
  }

  // Pull — pull-up / chin-up / row variants, hangs (grip/pull).
  if (
    name.includes("pull-up") ||
    name.includes("pullup") ||
    name.includes("pull up") ||
    name.includes("chin-up") ||
    name.includes("chinup") ||
    name.includes("chin up") ||
    // Whole word: "narrow squat" / "throw" / "crow" are not rows.
    /\brow/.test(name) ||
    name.includes("commando") ||
    name.includes("muscle-up") ||
    name.includes("muscle up") ||
    name.includes("hang")
  ) {
    return "Pull";
  }

  // Lower-body moves whose names would otherwise hit a Core keyword
  // ("Lunge with Torso Twist", "High Knee March") or no keyword at all.
  if (
    name.includes("lunge") ||
    name.includes("clamshell") ||
    name.includes("donkey kick") ||
    name.includes("kickback") ||
    name.includes("fire hydrant") ||
    name.includes("high knee") ||
    name.includes("nordic") ||
    name.includes("rdl") ||
    name.includes("bridge") ||
    name.includes("thrust")
  ) {
    return "Legs";
  }

  // Dip — any dip variant.
  // "Side Plank Hip Dip" is a core move, not a dip.
  if (name.includes("dip") && !name.includes("hip dip")) {
    return "Dip";
  }

  // Core — checked before Legs so "leg raise" → Core (not Legs via "leg"),
  // and "sit-up" (hyphen) is used instead of "sit up" so "wall sit" stays Legs.
  if (
    name.includes("leg raise") ||
    name.includes("sit-up") ||
    name.includes("situp") ||
    name.includes("crunch") ||
    name.includes("plank") ||
    name.includes("hollow") ||
    name.includes("dead bug") ||
    name.includes("superman") ||
    name.includes("l-sit") ||
    name.includes("lsit") ||
    name.includes("v-up") ||
    name.includes("vup") ||
    name.includes("twist") ||
    name.includes("mountain climber") ||
    name.includes("climber") ||
    name.includes("bicycle") ||
    name.includes("inchworm") ||
    name.includes("crawl") ||
    name.includes("core")
  ) {
    return "Core";
  }

  // Legs — squats, lunges, jumps, bounds, calf, step-ups, glute/hip, burpees.
  if (
    name.includes("squat") ||
    name.includes("lunge") ||
    name.includes("jump") ||
    name.includes("bound") ||
    name.includes("calf") ||
    name.includes("step-up") ||
    name.includes("stepup") ||
    name.includes("step up") ||
    name.includes("wall sit") ||
    name.includes("glute") ||
    name.includes("hip") ||
    name.includes("leg") ||
    name.includes("burpee") ||
    name.includes("man maker") ||
    name.includes("good morning") ||
    name.includes("balance")
  ) {
    return "Legs";
  }

  // Fallback: unknown exercises default to Core (neutral, low collision risk).
  return "Core";
}

/**
 * Returns the effective movement category of a single card in a deck.
 *
 * - Ace / King (modifiers with no own exercise) inherit the category of the
 *   nearest preceding non-modifier card, mirroring how their reps are resolved
 *   from the previous card during the workout.
 * - Jokers with a combo list use the category of the first exercise in the
 *   combo (per spec). Jokers without a combo use their own exercise name.
 * - Queens and number cards use their own exercise name.
 */
function getCardMovementCategory(
  card: LocalCard,
  index: number,
  deck: LocalCard[],
): string {
  if (card.isAce || card.isKing) {
    for (let j = index - 1; j >= 0; j--) {
      const prev = deck[j]!;
      if (!prev.isAce && !prev.isKing) {
        return getMovementCategory(prev.exerciseName);
      }
    }
    // No preceding non-modifier card: no inherited category → cannot collide.
    return "";
  }
  if (card.isJoker && card.jokerComboList && card.jokerComboList.length > 0) {
    return getMovementCategory(card.jokerComboList[0]!.exerciseName);
  }
  return getMovementCategory(card.exerciseName);
}

/**
 * Counts 2-back collisions: adjacent pairs (i, i+1) and skip-one pairs
 * (i-1, i+1) that share the same category. A modifier that directly
 * inherits its category from the non-modifier card immediately before it is
 * exempted from the adjacent-pair check — that pairing is structurally
 * always equal (the modifier borrows its neighbour's category by
 * definition), not a real repeat, and treating it as one would make the fix
 * loop spin on an unresolvable "collision" forever.
 */
function countCategoryCollisions<T>(
  deck: T[],
  eff: string[],
  isModifier?: (item: T) => boolean,
): number {
  let count = 0;
  for (let i = 0; i < deck.length - 1; i++) {
    const j = i + 1;
    const isAnchorOfModifier =
      !!isModifier && isModifier(deck[j]!) && !isModifier(deck[i]!);
    if (!isAnchorOfModifier && eff[i] !== "" && eff[i] === eff[j]) count++;
    if (
      i - 1 >= 0 &&
      eff[i - 1] !== "" &&
      eff[j] !== "" &&
      eff[i - 1] === eff[j]
    )
      count++;
  }
  return count;
}

/**
 * Single fix-up pass (per spec): iterate the deck. When item N+1 collides
 * (per countCategoryCollisions's 2-back rule) with item N or item N-1, swap
 * N+1 with another card. Candidates are tried nearest-forward-first, then
 * nearest-backward, but a swap is only committed if it strictly reduces the
 * deck's total collision count — a "first safe-looking candidate" swap can
 * silently create a new collision elsewhere, and two such fixes can then
 * undo each other forever (confirmed by simulation: naive first-candidate
 * selection ping-pongs the same pair of cards indefinitely). Requiring
 * strict improvement guarantees termination within a bounded number of
 * swaps.
 *
 * Modifier guard: Ace/King (or equivalent) cards are never moved and are
 * never chosen as a swap-in candidate. A useful consequence: since the set
 * of indices holding a modifier is therefore fixed for the whole pass, a
 * non-modifier card's effective category depends only on the card itself
 * (never on its position), and a modifier's depends only on whatever
 * currently sits at the fixed index right before it. That lets every
 * candidate trial below be evaluated and (if rejected) undone in O(1)
 * instead of recomputing categories for the whole deck per candidate —
 * needed because the naive O(deck length) per-candidate version measured
 * multiple SECONDS of worst-case latency against the real exercise catalog
 * (some category/difficulty pools are far more skewed than a synthetic
 * uniform test suggested), which is unusable for a synchronous deck build.
 */
function fixNoConsecutiveCategoriesOnce<T>(
  items: T[],
  getCategory: (item: T, index: number, arr: T[]) => string,
  isModifier?: (item: T) => boolean,
): T[] {
  const deck = [...items];
  const n = deck.length;
  if (n < 2) return deck;

  const eff = deck.map((c, i) => getCategory(c, i, deck));

  const adjacentCollides = (i: number): boolean => {
    const j = i + 1;
    if (j >= n) return false;
    const isAnchorOfModifier =
      !!isModifier && isModifier(deck[j]!) && !isModifier(deck[i]!);
    return (
      eff[i] !== "" && eff[j] !== "" && eff[i] === eff[j] && !isAnchorOfModifier
    );
  };
  const skipCollides = (i: number): boolean => {
    const j = i + 1;
    if (i - 1 < 0 || j >= n) return false;
    return eff[i - 1] !== "" && eff[j] !== "" && eff[i - 1] === eff[j];
  };
  const totalCollisions = (): number => {
    let count = 0;
    for (let i = 0; i < n - 1; i++) {
      if (adjacentCollides(i)) count++;
      if (skipCollides(i)) count++;
    }
    return count;
  };
  // Sum of collisions among the handful of pairs whose result can possibly
  // depend on the content currently at index p, for each p in `positions` —
  // i.e. pairs (p-1,p), (p,p+1), and the skip-one pairs referencing them.
  // A swap only ever touches two indices, so scoping the before/after
  // comparison to just their neighborhoods is exact, not approximate.
  const localCount = (positions: number[]): number => {
    const idxs = new Set<number>();
    for (const p of positions) {
      for (const d of [-1, 0, 1]) {
        const i = p + d;
        if (i >= 0 && i < n - 1) idxs.add(i);
      }
    }
    let count = 0;
    for (const i of idxs) {
      if (adjacentCollides(i)) count++;
      if (skipCollides(i)) count++;
    }
    return count;
  };

  let iterations = 0;
  const maxIterations = n * 10;
  let changed = true;

  while (changed && iterations < maxIterations) {
    changed = false;
    iterations++;
    if (totalCollisions() === 0) break;

    for (let i = 0; i < n - 1; i++) {
      const j = i + 1;
      if (!adjacentCollides(i) && !skipCollides(i)) continue;
      if (isModifier?.(deck[j]!)) continue; // never move a modifier card

      const candidateOrder: number[] = [];
      for (let k = j + 1; k < n; k++) candidateOrder.push(k);
      for (let k = i - 1; k >= 0; k--) candidateOrder.push(k);

      let applied = false;
      for (const k of candidateOrder) {
        if (isModifier?.(deck[k]!)) continue; // never relocate a modifier

        const beforeLocal = localCount([j, k]);

        // Trial swap: card content moves, so its effective category moves
        // with it. A modifier immediately after j or k (if any) inherits
        // whatever now sits at that fixed preceding index.
        const oldEffJ = eff[j]!;
        const oldEffK = eff[k]!;
        const jNextMod = j + 1 < n && !!isModifier?.(deck[j + 1]!);
        const kNextMod = k + 1 < n && !!isModifier?.(deck[k + 1]!);
        const oldEffJNext = jNextMod ? eff[j + 1]! : "";
        const oldEffKNext = kNextMod ? eff[k + 1]! : "";

        [deck[j], deck[k]] = [deck[k]!, deck[j]!];
        eff[j] = oldEffK;
        eff[k] = oldEffJ;
        if (jNextMod) eff[j + 1] = oldEffK;
        if (kNextMod) eff[k + 1] = oldEffJ;

        if (localCount([j, k]) < beforeLocal) {
          changed = true;
          applied = true;
          break;
        }

        // No improvement — undo the trial swap.
        [deck[j], deck[k]] = [deck[k]!, deck[j]!];
        eff[j] = oldEffJ;
        eff[k] = oldEffK;
        if (jNextMod) eff[j + 1] = oldEffJNext;
        if (kNextMod) eff[k + 1] = oldEffKNext;
      }
      if (applied) break; // re-scan from the top after a committed swap
    }
  }

  return deck;
}

/** Randomly permutes only the non-modifier slots of `items`, leaving every
 * modifier card's position untouched — used between fix-up attempts so a
 * pool that's hard (but not impossible) to satisfy gets a fresh arrangement
 * to work with, without disturbing the session-length placement rules
 * applyCardDistributionAlgorithm already applied to Ace/King cards. */
function shuffleNonModifierSlots<T>(
  items: T[],
  isModifier?: (item: T) => boolean,
): T[] {
  const deck = [...items];
  const idxs: number[] = [];
  for (let i = 0; i < deck.length; i++) {
    if (!isModifier || !isModifier(deck[i]!)) idxs.push(i);
  }
  const vals = idxs.map((i) => deck[i]!);
  for (let i = vals.length - 1; i > 0; i--) {
    const r = Math.floor(Math.random() * (i + 1));
    [vals[i], vals[r]] = [vals[r]!, vals[i]!];
  }
  idxs.forEach((idx, k) => {
    deck[idx] = vals[k]!;
  });
  return deck;
}

/**
 * Generic reorder pass: reorders `items` so that no two items within a
 * 2-card lookback share the same category (computed via `getCategory`,
 * which may depend on position — e.g. Ace/King inherit the previous card's
 * category) — i.e. item i+1 must differ from both item i and item i-1, not
 * just the strictly adjacent one. A 1-back-only check lets sequences like
 * Push, Legs, Push, Legs, Push through untouched, since no two neighbours
 * ever match even though Push reappears every other card.
 *
 * Runs fixNoConsecutiveCategoriesOnce, and if a pool is tight enough that
 * one pass can't fully satisfy the rule, retries with the non-modifier
 * cards reshuffled (up to maxAttempts times), keeping whichever attempt
 * leaves the fewest collisions. A pool that still can't be fully resolved
 * after every attempt is a content gap (too many cards of one category for
 * the deck length), not a shuffle bug — see exerciseCatalog.ts.
 */
export function reorderNoConsecutiveCategories<T>(
  items: T[],
  getCategory: (item: T, index: number, arr: T[]) => string,
  isModifier?: (item: T) => boolean,
): T[] {
  if (items.length < 2) return [...items];

  const countFor = (deck: T[]) =>
    countCategoryCollisions(
      deck,
      deck.map((c, i) => getCategory(c, i, deck)),
      isModifier,
    );

  let best = fixNoConsecutiveCategoriesOnce(items, getCategory, isModifier);
  let bestCount = countFor(best);

  const maxAttempts = 8;
  for (let attempt = 1; attempt < maxAttempts && bestCount > 0; attempt++) {
    const reshuffled = shuffleNonModifierSlots(items, isModifier);
    const candidate = fixNoConsecutiveCategoriesOnce(
      reshuffled,
      getCategory,
      isModifier,
    );
    const candidateCount = countFor(candidate);
    if (candidateCount < bestCount) {
      best = candidate;
      bestCount = candidateCount;
    }
  }

  return best;
}

/**
 * Second shuffle pass for the workout deck: ensures no two consecutive cards
 * share the same movement category (Push / Pull / Dip / Core / Legs). Runs
 * AFTER fisherYatesShuffle, ensureNoConsecutiveExercises, and
 * applyCardDistributionAlgorithm — it only validates and fixes collisions,
 * it does not remove the initial randomness.
 */
export function ensureNoConsecutiveMovementCategories(
  deck: LocalCard[],
): LocalCard[] {
  return reorderNoConsecutiveCategories(
    deck,
    getCardMovementCategory,
    (c) => c.isAce || c.isKing,
  );
}

// ─── Global Card Distribution Algorithm ────────────────────────────────────────

/**
 * Ensures the first `sessionLength` cards (the actual played window) show
 * at least `minDistinct` different exercises — see the target-formula
 * comment inside for how that number is chosen. Swaps an underrepresented
 * exercise from outside the window in for the most-duplicated exercise
 * still inside it, repeating in full passes until the target is hit or no
 * further progress is possible (a single pass can leave real swaps on the
 * table: an exercise near the end of the candidate list can fail to find a
 * target slot simply because every in-window duplicate available *at that
 * moment* was already consumed by earlier swaps in the same pass, even
 * though the resulting window now has fresh duplicates a follow-up pass
 * could use — confirmed by simulation to matter, not a hypothetical).
 *
 * Called twice by buildLocalDeck: once inside applyCardDistributionAlgorithm
 * (Rule 4), and once more at the very end, after the movement-category and
 * final exact-name dedup passes — both of those reorder the *entire* deck
 * with no concept of "the session window," so either can undo Rule 4's
 * placement by swapping a card this function carefully put inside the
 * window back out past it. Running this again last closes that gap
 * (confirmed by simulation: without the second call, session windows would
 * land up to ~2 short of even the jittered target's floor). It's safe to
 * run after the final exact-name-dedup pass specifically because this
 * function only ever swaps in an exercise that ends up as some *other*
 * exercise's duplicate being pushed out — it doesn't introduce a new
 * exact-name adjacency on its own accord in the common case, and on the
 * rare case it does, a duplicated exercise adjacent to itself is still
 * strictly better than the alternative (this exercise never appearing in
 * the session at all).
 */
function ensureExerciseVarietyBySessionLength(
  cards: LocalCard[],
  sessionLength: number,
): LocalCard[] {
  const deck = [...cards];
  const isJokerCard = (c: LocalCard) => !!c.jokerComboList || c.isJoker;
  const isModifier = (c: LocalCard) => c.isAce || c.isKing;

  const sessionSlice = deck.slice(0, sessionLength);
  const distinctExercises = new Set(
    sessionSlice
      .filter((c) => !isModifier(c) && !isJokerCard(c))
      .map((c) => c.exerciseName),
  );
  // `allExercises` is every distinct exercise this specific category/
  // difficulty/gender combo actually has (derived from the full padded
  // pool, not just the session window) — the real ceiling on how much
  // variety a session can possibly show, which is what makes the target
  // below scale correctly per deck instead of using one fixed number for
  // every combo regardless of how large its pool actually is.
  const allExercises = [
    ...new Set(
      deck
        .filter((c) => !isModifier(c) && !isJokerCard(c))
        .map((c) => c.exerciseName),
    ),
  ];
  const poolSize = allExercises.length;
  // Aim for ~60% of the session length distinct — chosen so it lands on a
  // real, requested data point (10-card session, 13-exercise pool -> 6
  // distinct) while naturally saturating at the pool size once a session is
  // long enough to ask for more variety than the pool actually has: once
  // the 60% target reaches or exceeds the pool, EVERY exercise in the pool
  // is guaranteed to appear at least once (deterministic, no jitter — a
  // 52-card session should never leave part of the pool unused). Below
  // that saturation point, a small +/-2 jitter keeps the target from being
  // the exact same number every single session on the same deck (e.g. a
  // 20-card session lands somewhere in 10-14, not always exactly 12).
  const baseTarget = Math.ceil(sessionLength * 0.6);
  const minDistinct =
    baseTarget >= poolSize
      ? poolSize
      : Math.min(
          poolSize,
          Math.max(
            Math.min(4, poolSize),
            // Jitter only upward: a downward jitter let a 10-card deal drop
            // to 4-5 distinct exercises, which testers read as repetitive.
            baseTarget + Math.floor(Math.random() * 3),
          ),
        );

  if (distinctExercises.size < minDistinct) {
    let swapsNeeded = minDistinct - distinctExercises.size;
    let madeProgress = true;
    while (swapsNeeded > 0 && madeProgress) {
      madeProgress = false;
      const underRepresented = allExercises.filter(
        (e) => !distinctExercises.has(e),
      );
      for (const exercise of underRepresented) {
        if (swapsNeeded <= 0) break;
        const srcIdx = deck.findIndex(
          (c, i) =>
            i >= sessionLength &&
            c.exerciseName === exercise &&
            !isModifier(c),
        );
        if (srcIdx === -1) continue;
        const exerciseCounts = new Map<string, number[]>();
        for (let i = 0; i < Math.min(sessionLength, deck.length); i++) {
          const c = deck[i]!;
          if (!c || isModifier(c) || isJokerCard(c)) continue;
          const arr = exerciseCounts.get(c.exerciseName) ?? [];
          arr.push(i);
          exerciseCounts.set(c.exerciseName, arr);
        }
        let tgtIdx = -1;
        let maxCount = 0;
        for (const [, indices] of exerciseCounts) {
          if (indices.length > maxCount && indices.length > 1) {
            maxCount = indices.length;
            tgtIdx = indices[indices.length - 1]!;
          }
        }
        if (tgtIdx >= 0) {
          [deck[tgtIdx], deck[srcIdx]] = [deck[srcIdx]!, deck[tgtIdx]!];
          distinctExercises.add(exercise);
          swapsNeeded--;
          madeProgress = true;
        }
      }
    }
  }

  // Cap repeats: no exercise more than 2x per 10 cards in the session window,
  // swapping extras with later cards of an exercise still under the cap.
  const cap = Math.max(2, Math.ceil(sessionLength / 5));
  const end = Math.min(sessionLength, deck.length);
  const countIn = (name: string) => {
    let n = 0;
    for (let i = 0; i < end; i++) {
      const c = deck[i]!;
      if (!isModifier(c) && !isJokerCard(c) && c.exerciseName === name) n++;
    }
    return n;
  };
  for (let i = end - 1; i >= 0; i--) {
    const c = deck[i]!;
    if (isModifier(c) || isJokerCard(c) || countIn(c.exerciseName) <= cap) continue;
    const srcIdx = deck.findIndex(
      (d, j) =>
        j >= end &&
        !isModifier(d) &&
        !isJokerCard(d) &&
        countIn(d.exerciseName) < cap,
    );
    if (srcIdx === -1) break; // pool too small to go lower; keep the deck full
    [deck[i], deck[srcIdx]] = [deck[srcIdx]!, deck[i]!];
  }

  return deck;
}

export function applyCardDistributionAlgorithm(
  cards: LocalCard[],
  difficulty: "Beginner" | "Advanced" | "Pro",
  sessionLength: number,
): LocalCard[] {
  let deck = [...cards];

  // ── Rule 1: Joker Cap ────────────────────────────────────────────────────────
  const isJokerCard = (c: LocalCard) => !!c.jokerComboList || c.isJoker;

  if (difficulty === "Pro") {
    // Max 2 jokers. Keep only 2, remove the rest.
    let jokerCount = 0;
    deck = deck.filter((c) => {
      if (!isJokerCard(c)) return true;
      jokerCount++;
      return jokerCount <= 2;
    });
    // Enforce: first joker cannot appear before index 24, second before index 49.
    const jokerIndices = deck
      .map((c, i) => (isJokerCard(c) ? i : -1))
      .filter((i) => i >= 0);
    if (jokerIndices.length >= 1 && jokerIndices[0]! < 24) {
      const ji = jokerIndices[0]!;
      const [joker] = deck.splice(ji, 1);
      deck.splice(24, 0, joker!);
    }
    if (jokerIndices.length >= 2) {
      const newJIdx = deck
        .map((c, i) => (isJokerCard(c) ? i : -1))
        .filter((i) => i >= 0);
      if (newJIdx.length >= 2 && newJIdx[1]! < 49) {
        const ji = newJIdx[1]!;
        const [joker] = deck.splice(ji, 1);
        deck.splice(Math.min(49, deck.length), 0, joker!);
      }
      // No consecutive jokers
      const jIdx2 = deck
        .map((c, i) => (isJokerCard(c) ? i : -1))
        .filter((i) => i >= 0);
      if (jIdx2.length >= 2 && jIdx2[1]! === jIdx2[0]! + 1) {
        const ji = jIdx2[1]!;
        const [joker] = deck.splice(ji, 1);
        deck.splice(Math.min(ji + 2, deck.length), 0, joker!);
      }
    }
  } else {
    // Beginner/Advanced: keep max 1 joker
    let jokerCount = 0;
    deck = deck.filter((c) => {
      if (!isJokerCard(c)) return true;
      jokerCount++;
      return jokerCount <= 1;
    });
  }

  // ── Rule 2: Ace and King Frequency ──────────────────────────────────────────
  // Total modifier count (Ace ×2 + King ÷2 combined) scales with session
  // length only — the same target range applies to every difficulty and
  // every deck: 2 in a 10-card session, 3 in a 20-card session, and 4-6 in
  // a full 52-card deck.
  const isModifier = (c: LocalCard) => c.isAce || c.isKing;

  let totalModifierMin: number;
  let totalModifierMax: number;
  if (sessionLength <= 10) {
    totalModifierMin = 2;
    totalModifierMax = 2;
  } else if (sessionLength <= 20) {
    totalModifierMin = 3;
    totalModifierMax = 3;
  } else {
    totalModifierMin = 4;
    totalModifierMax = 6;
  }
  const totalModifierTarget =
    totalModifierMin +
    Math.floor(Math.random() * (totalModifierMax - totalModifierMin + 1));

  // Split as evenly as possible between Ace and King; an odd total goes
  // randomly to one side so it isn't always the same modifier that "wins".
  const modifierHalf = Math.floor(totalModifierTarget / 2);
  const oddModifier = totalModifierTarget % 2;
  const oddGoesToAce = oddModifier === 1 && Math.random() < 0.5;
  const aceTarget = modifierHalf + (oddGoesToAce ? 1 : 0);
  const kingTarget =
    modifierHalf + (oddModifier === 1 && !oddGoesToAce ? 1 : 0);

  const currentAces = deck.filter((c) => c.isAce);
  const currentKings = deck.filter((c) => c.isKing);

  // Trim excess aces
  if (currentAces.length > aceTarget) {
    let removed = 0;
    deck = deck.filter((c) => {
      if (!c.isAce) return true;
      if (removed < currentAces.length - aceTarget) {
        removed++;
        return false;
      }
      return true;
    });
  }
  // Trim excess kings
  if (currentKings.length > kingTarget) {
    let removed = 0;
    deck = deck.filter((c) => {
      if (!c.isKing) return true;
      if (removed < currentKings.length - kingTarget) {
        removed++;
        return false;
      }
      return true;
    });
  }
  // buildLocalDeck always builds the FULL ~54-card pool here (this function
  // has no idea the caller is about to do `full.slice(0, cardCount)`), so a
  // modifier that's merely "kept" by the trim above can still end up
  // shuffled past the slice cutoff and never actually be drawn. Every kept
  // or added modifier below must land within the first `sessionLength`
  // cards — that's the only slice of `deck` the player will ever see.
  const windowSize = Math.max(2, Math.min(sessionLength, deck.length));

  // Relocate any surviving ace/king that landed outside the visible window.
  const relocateIntoWindow = (isTarget: (c: LocalCard) => boolean) => {
    for (let i = deck.length - 1; i >= windowSize; i--) {
      if (!isTarget(deck[i]!)) continue;
      const [card] = deck.splice(i, 1);
      const pos = 1 + Math.floor(Math.random() * (windowSize - 1));
      deck.splice(pos, 0, card!);
    }
  };
  relocateIntoWindow((c) => c.isAce);
  relocateIntoWindow((c) => c.isKing);

  // Add missing aces
  const acesNow = deck.filter((c) => c.isAce);
  const kingsNow = deck.filter((c) => c.isKing);
  const aceTemplate: LocalCard = acesNow[0] ?? {
    id: "Hearts-Ace",
    rank: "Ace",
    suit: "Hearts",
    exerciseName: "",
    reps: 0,
    isJoker: false,
    isAce: true,
    isKing: false,
  };
  const kingTemplate: LocalCard = kingsNow[0] ?? {
    id: "Spades-King",
    rank: "King",
    suit: "Spades",
    exerciseName: "",
    reps: 0,
    isJoker: false,
    isAce: false,
    isKing: true,
  };
  for (let i = acesNow.length; i < aceTarget; i++) {
    let pos = 1 + Math.floor(Math.random() * (windowSize - 1));
    if (deck[pos - 1] && isModifier(deck[pos - 1]!))
      pos = Math.min(pos + 2, windowSize);
    deck.splice(pos, 0, { ...aceTemplate, id: `Hearts-Ace-extra-${i}` });
  }
  for (let i = kingsNow.length; i < kingTarget; i++) {
    let pos = 1 + Math.floor(Math.random() * (windowSize - 1));
    if (deck[pos - 1] && isModifier(deck[pos - 1]!))
      pos = Math.min(pos + 2, windowSize);
    deck.splice(pos, 0, { ...kingTemplate, id: `Spades-King-extra-${i}` });
  }

  // Fix: no modifier at index 0, no consecutive modifier pairs — prefer a
  // swap partner still inside the visible window so the fix-up never
  // shuffles a modifier back out past the slice cutoff.
  if (deck.length > 0 && deck[0] && isModifier(deck[0]!)) {
    let swapIdx = deck.findIndex(
      (c, i) => i > 0 && i < windowSize && !isModifier(c),
    );
    if (swapIdx === -1) {
      swapIdx = deck.findIndex((c, i) => i > 0 && !isModifier(c));
    }
    if (swapIdx > 0) {
      [deck[0], deck[swapIdx]] = [deck[swapIdx]!, deck[0]!];
    }
  }
  for (let i = 0; i < deck.length - 1; i++) {
    if (
      deck[i] &&
      deck[i + 1] &&
      isModifier(deck[i]!) &&
      isModifier(deck[i + 1]!)
    ) {
      let swapIdx = deck.findIndex(
        (c, j) => j > i + 1 && j < windowSize && !isModifier(c),
      );
      if (swapIdx === -1) {
        swapIdx = deck.findIndex((c, j) => j > i + 1 && !isModifier(c));
      }
      if (swapIdx > i + 1) {
        [deck[i + 1], deck[swapIdx]] = [deck[swapIdx]!, deck[i + 1]!];
      }
    }
  }

  // ── Rule 3: No Consecutive Same Suit ────────────────────────────────────────
  let changed3 = true;
  let iter3 = 0;
  while (changed3 && iter3++ < deck.length * 3) {
    changed3 = false;
    for (let i = 0; i < deck.length - 1; i++) {
      const a = deck[i]!;
      const b = deck[i + 1]!;
      if (!a || !b || isModifier(a) || isModifier(b)) continue;
      if (a.suit === b.suit && a.suit !== "Joker") {
        let swapIdx = -1;
        for (let j = i + 2; j < deck.length; j++) {
          const dj = deck[j]!;
          if (!isModifier(dj) && dj.suit !== a.suit && dj.suit !== "Joker") {
            swapIdx = j;
            break;
          }
        }
        if (swapIdx > i + 1) {
          [deck[i + 1], deck[swapIdx]] = [deck[swapIdx]!, deck[i + 1]!];
          changed3 = true;
        }
      }
    }
  }

  // Rule 4: Exercise Variety by Session Length — see
  // ensureExerciseVarietyBySessionLength below. Also re-run at the very end
  // of buildLocalDeck (after the movement-category and final exact-name
  // passes), since those don't know about the session window and can
  // undo this pass's work — see that call site for why.
  deck = ensureExerciseVarietyBySessionLength(deck, sessionLength);

  return deck;
}

const NO_EQUIPMENT: EquipmentProfile = {
  weightVest: false,
  resistanceBandLong: false,
  resistanceBandShort: false,
  rings: false,
};

/** Mirrors the gender-lookup pattern above — reads whichever onboarding
 * blob is active (guest vs. logged-in) directly from localStorage. */
export function readEquipmentProfile(guestMode: boolean): EquipmentProfile {
  try {
    const key = guestMode ? "mbw_guest_onboarding" : "mbw_onboarding";
    const raw = localStorage.getItem(key);
    if (!raw) return NO_EQUIPMENT;
    const parsed = JSON.parse(raw) as { equipment?: EquipmentProfile };
    return parsed.equipment ?? NO_EQUIPMENT;
  } catch {
    return NO_EQUIPMENT;
  }
}

/** Exported only for deckBuild.simulation.test.ts, which builds real decks across every category/difficulty/gender combo to catch exercise-repetition regressions the synthetic-fixture unit tests above can't — every other caller goes through useWorkout()'s start(). */
const isMod = (c: LocalCard | undefined) => !c || c.isAce || c.isKing || c.isJoker;

/** Same rule as ensureNoConsecutiveExercises: no exercise again within 2 cards (Ace/King repeat the one before). */
function orderOk(d: LocalCard[]): boolean {
  const names = d.map((c, i) => {
    if (!c.isAce && !c.isKing) return c.exerciseName;
    for (let j = i - 1; j >= 0; j--) if (!d[j]!.isAce && !d[j]!.isKing) return d[j]!.exerciseName;
    return "";
  });
  for (let j = 1; j < d.length; j++) {
    const anchor = (d[j]!.isAce || d[j]!.isKing) && !(d[j - 1]!.isAce || d[j - 1]!.isKing);
    if (!anchor && names[j] && names[j] === names[j - 1]) return false;
    if (j >= 2 && names[j] && names[j] === names[j - 2]) return false;
  }
  return true;
}

/** Swaps two cards only if the order still passes orderOk. */
function trySwap(d: LocalCard[], i: number, k: number): boolean {
  [d[i], d[k]] = [d[k]!, d[i]!];
  if (orderOk(d)) return true;
  [d[i], d[k]] = [d[k]!, d[i]!];
  return false;
}

const easy = (c: LocalCard | undefined) => !isMod(c) && Number(c!.rank) <= 6;

/**
 * Beginner sessions open on an easy card (rank 2-6), not 10 push-ups, a Queen or a Joker.
 * A short session can be dealt no easy card at all; then one is swapped with `spare`
 * (changed in place), the same exercise if possible, so the mix of exercises stays as composed.
 */
export function easyFirstCard(win: LocalCard[], spare: LocalCard[] = []): LocalCard[] {
  const out = [...win];
  if (!out.length || easy(out[0])) return out;
  const wasOk = orderOk(out);
  if (!out.some(easy)) {
    const pool = spare.filter(easy);
    const trade = (same: (a: LocalCard, b: LocalCard) => boolean, force = false) =>
      out.some((c, i) => {
        const swap = isMod(c) ? undefined : pool.find((p) => same(p, c));
        if (!swap) return false;
        out[i] = swap;
        if (force || !wasOk || orderOk(out)) {
          spare[spare.indexOf(swap)] = c;
          return true;
        }
        out[i] = c;
        return false;
      });
    trade((a, b) => a.exerciseName === b.exerciseName) ||
      trade((a, b) => a.suit === b.suit) ||
      trade(() => true) ||
      trade(() => true, true);
    if (easy(out[0])) return out;
  }
  for (let k = 1; k < out.length; k++) {
    if (!easy(out[k])) continue;
    if (!wasOk) { [out[0], out[k]] = [out[k]!, out[0]!]; return out; }
    if (trySwap(out, 0, k)) return out;
  }
  // Every swap repeats an exercise too soon: an easy opening matters more.
  const k = out.findIndex(easy);
  if (k > 0) out.unshift(...out.splice(k, 1));
  return out;
}

/**
 * A King halves the card before it, but never below 3 reps, so after a 3-rep card it changes
 * nothing. Move such a King one card later, where it halves a bigger card.
 */
export function placeKingsUsefully(win: LocalCard[]): LocalCard[] {
  const out = [...win];
  for (let i = 1; i < out.length - 1; i++) {
    const prev = out[i - 1]!;
    const next = out[i + 1]!;
    if (!out[i]!.isKing || isMod(prev) || prev.holdSeconds || prev.reps > 3) continue;
    if (isMod(next) || next.reps < 4) continue;
    if (trySwap(out, i, i + 1)) i++;
  }
  return out;
}

export function buildLocalDeck(
  _deckId: string,
  cardCount: number,
  category: DeckCategory = "UpperBody",
  difficulty: DeckDifficulty = "Beginner",
  gender: WorkoutGender = "male",
  equipment: EquipmentProfile = NO_EQUIPMENT,
  /** The session length actually requested by the user (10/20/52) — kept
   * separate from `cardCount`, which callers pad with extra headroom so
   * there are still enough cards left after exclusion-filtering. Passing
   * the padded value into the distribution algorithm below used to
   * corrupt its Ace/King frequency targets and its exercise-variety
   * window (both are threshold-based on session length), which is why the
   * ×2/÷2 modifier cards behaved inconsistently — most reliably showing up
   * only once the "real" window had already passed and they'd been
   * shuffled toward the end of the padded pool. */
  sessionLength: number = cardCount,
  /** recentWeights() of this deck's last workouts, so the next deal differs. */
  recent?: Record<string, number>,
): LocalCard[] {
  const richConfig = getDeckExerciseConfig(category, difficulty, gender);
  const simple = getDeckExercises(category, difficulty, gender);

  // Intentionally-empty deck (e.g. men's Core/FullBody, all women's decks):
  // no rich config and no simple 4-tuple. Return an empty deck gracefully
  // instead of fabricating default exercises.
  if (!richConfig && !simple) {
    return [];
  }

  const suitMap = buildSuitExerciseMap(category, difficulty, gender);
  let full = fisherYatesShuffle(
    buildFullDeck(suitMap, richConfig, category, equipment, maxCardReps(difficulty)),
  );

  // Never start with King or Ace — swap with first non-modifier card
  if (full.length > 0 && (full[0]?.isAce || full[0]?.isKing)) {
    const swapIdx = full.findIndex((c, i) => i > 0 && !c.isAce && !c.isKing);
    if (swapIdx > 0) {
      const temp = full[0]!;
      full[0] = full[swapIdx]!;
      full[swapIdx] = temp;
    }
  }

  // Prevent consecutive same-exercise cards (including Ace/King inheriting previous exercise)
  full = ensureNoConsecutiveExercises(full);

  // Apply global card distribution algorithm — uses the real requested
  // session length, not the padded pool size (see sessionLength param doc).
  full = applyCardDistributionAlgorithm(full, difficulty, sessionLength);

  // Session composer: decides WHICH cards make up the played window (equal
  // share per suit, mixed rep ranges, nothing you did in your last workouts
  // if it can help it). See src/lib/sessionComposer.ts.
  const composed = composeSession(
    full.slice(0, sessionLength),
    full.slice(sessionLength),
    recent,
  );

  // Then the order: no two cards of the same movement category in a row
  // (best effort on skewed decks), and never the same exercise twice in a
  // row (the hard rule). Window and padding are ordered separately so the
  // composed window never loses cards to the padding.
  const win = ensureNoConsecutiveExercises(
    ensureNoConsecutiveMovementCategories(composed.window),
  );
  const rest = ensureNoConsecutiveExercises(composed.spare);
  const nameAt = (c: LocalCard | undefined) => (!c || c.isAce || c.isKing ? "" : c.exerciseName);
  if (rest.length > 1 && win.length && nameAt(win[win.length - 1]) === nameAt(rest[0])) {
    const k = rest.findIndex(
      (c, i) =>
        i > 0 &&
        nameAt(c) !== nameAt(rest[0]) &&
        nameAt(rest[i - 1]) !== nameAt(rest[0]) &&
        (i + 1 >= rest.length || nameAt(rest[i + 1]) !== nameAt(rest[0])),
    );
    if (k > 0) [rest[0], rest[k]] = [rest[k]!, rest[0]!];
  }
  full = [...placeKingsUsefully(difficulty === "Beginner" ? easyFirstCard(win, rest) : win), ...rest];

  const deck = full.slice(0, cardCount).map((c) => ({
    ...c,
    holdSeconds: randomHoldSeconds(c.exerciseName, difficulty) ?? c.holdSeconds,
  }));

  // Preload all exercise images for instant display during workout
  setTimeout(() => {
    const seen = new Set<string>();
    for (const card of deck) {
      const src =
        card.imagePath ?? resolveExerciseIllustration(card.exerciseName, gender);
      if (!seen.has(src)) {
        seen.add(src);
        const img = new Image();
        img.src = src;
      }
    }
  }, 0);

  return deck;
}

// ─── Calorie estimation ─────────────────────────────────────────────────────
// Both the pre-workout estimate (WorkoutSetupPage) and the live/final
// post-workout total (getWorkoutStats below) go through
// src/lib/calories.ts's estimateCardCalories — the two helpers here just
// adapt it to "a list of actually-played cards" (post-workout) vs. "the
// average card in a not-yet-played deck" (pre-workout), so both numbers
// come from the same per-exercise-type formula.

/** Estimated calories for the cards drawn so far in a live session. */
function estimateSessionCalories(
  cards: LocalSessionCard[],
  elapsedSeconds: number,
  weightKg?: number,
  age?: number,
  heightCm?: number,
): number {
  const inputs = cards.map((sc) => {
    const isJoker = sc.card.suit === "Joker" || sc.card.rank === "Joker";
    return {
      movementCategory: isJoker
        ? "Core"
        : getMovementCategory(sc.card.exercise),
      reps: isJoker ? undefined : sc.reps,
      holdSeconds: sc.card.holdSeconds ?? (isJoker ? 30 : undefined),
      eachLeg: sc.card.eachLeg,
      eachSide: sc.card.eachSide,
      exerciseName: isJoker ? undefined : sc.card.exercise,
    };
  });
  return estimateWorkoutCalories(inputs, elapsedSeconds, {
    weightKg,
    age,
    heightCm,
  });
}

/**
 * Average estimated calories per card for a deck that hasn't been drawn
 * yet — walks every exercise the deck can produce (rich per-card config or
 * the simple 4-exercise tuple) and averages their individual estimates, so
 * the pre-workout number reflects the deck's real exercise mix instead of
 * a flat guess. Multiplying by the selected card count (see
 * cardCountToNumber) gives the session estimate shown on WorkoutSetupPage.
 */
export function estimateDeckAverageCaloriesPerCard(
  category: DeckCategory,
  difficulty: DeckDifficulty,
  gender: WorkoutGender,
  weightKg?: number,
  age?: number,
  heightCm?: number,
): number {
  const richConfig = getDeckExerciseConfig(category, difficulty, gender);
  const entries: {
    exerciseName: string;
    reps?: number;
    holdSeconds?: number;
    eachLeg?: boolean;
    eachSide?: boolean;
  }[] = [];

  if (richConfig) {
    for (const suitCfg of Object.values(richConfig.suits)) {
      for (const [rankKey, entry] of Object.entries(suitCfg.cardMap)) {
        entries.push({
          exerciseName: entry.exerciseName,
          reps: Number(rankKey),
          holdSeconds: entry.holdSeconds,
          eachLeg: entry.eachLeg,
          eachSide: entry.eachSide,
        });
      }
      entries.push({
        exerciseName: suitCfg.queen.exerciseName,
        reps: suitCfg.queen.reps,
        holdSeconds: suitCfg.queen.holdSeconds,
        eachLeg: suitCfg.queen.eachLeg,
        eachSide: suitCfg.queen.eachSide,
      });
    }
  } else {
    const simple = getDeckExercises(category, difficulty, gender);
    if (simple) {
      // Simple decks assign a rank number (2-12) as the rep count — use the
      // midpoint (7) as a representative rep count for the average.
      for (const exerciseName of simple) {
        entries.push({ exerciseName, reps: 7 });
      }
    }
  }

  if (entries.length === 0) return 0;

  const total = entries.reduce(
    (sum, e) =>
      sum +
      estimateCardCalories({
        movementCategory: getMovementCategory(e.exerciseName),
        reps: e.reps,
        holdSeconds: e.holdSeconds,
        eachLeg: e.eachLeg,
        eachSide: e.eachSide,
        weightKg,
        age,
        heightCm,
        exerciseName: e.exerciseName,
      }),
    0,
  );

  return (
    total / entries.length +
    recoveryCalories(RECOVERY_SECONDS_PER_CARD, { weightKg, age, heightCm })
  );
}

/**
 * FILM MODE helper: pulls an existing Pull-Up card and an existing Ace card
 * out of an already-built deck and re-places them at index 0 and 1, forcing
 * the opener to Pull-Up x10 → Ace (auto Pull-Up x20). Reuses real cards from
 * the deck (rather than fabricating new ones) so video/image assets stay
 * correct. No-ops if the deck has no Pull-Up or no Ace card.
 */
function rigFilmModePullupOpener(deck: LocalCard[]): LocalCard[] {
  const pullUpIdx = deck.findIndex(
    (c) =>
      !c.isAce &&
      !c.isKing &&
      !c.isJoker &&
      c.exerciseName.toLowerCase().includes("pull"),
  );
  if (pullUpIdx === -1) return deck;

  const aceIdx = deck.findIndex((c) => c.isAce);
  if (aceIdx === -1) return deck;

  const pullUpCard: LocalCard = { ...deck[pullUpIdx]!, reps: 10 };
  const aceCard = deck[aceIdx]!;

  const rest = deck.filter((_, i) => i !== pullUpIdx && i !== aceIdx);
  return [pullUpCard, aceCard, ...rest];
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useWorkout() {
  const store = useWorkoutStore();
  const navigate = useNavigate();
  const { weightKg, age, heightCm } = useOnboarding();

  const startWorkout = useCallback(
    async (customCount?: number, workoutGender?: WorkoutGender) => {
      const {
        selectedDeck,
        selectedCardCount,
        selectedCategory,
        selectedDifficulty,
        guestMode,
      } = store;
      // Allow starting if we have a deck or category+difficulty selection
      if (!selectedDeck && !selectedCategory) return;
      if (!customCount && !selectedCardCount) return;

      const category: DeckCategory = (selectedCategory ??
        "UpperBody") as DeckCategory;
      const difficulty: DeckDifficulty = (selectedDifficulty ??
        "Beginner") as DeckDifficulty;

      // Determine gender: explicit param > guest onboarding data > default male
      let gender: WorkoutGender = workoutGender ?? "male";
      if (guestMode && !workoutGender) {
        try {
          const raw = localStorage.getItem("mbw_guest_onboarding");
          if (raw) {
            const parsed = JSON.parse(raw) as { gender?: string };
            if (parsed.gender === "female" || parsed.gender === "male") {
              gender = parsed.gender as WorkoutGender;
            }
          }
        } catch {
          // ignore parse errors, fall back to male
        }
      }

      const cardCount = customCount ?? cardCountToNumber(selectedCardCount!);

      // Decks whose selected gender config is still empty (no rich config and
      // no simple 4-tuple) are not yet available. Show a coming-soon message
      // and bail out before building/shuffling the deck or navigating.
      const richConfig = getDeckExerciseConfig(category, difficulty, gender);
      const simple = getDeckExercises(category, difficulty, gender);
      if (!richConfig && !simple) {
        toast("Workout coming soon, excuse us 💀", {
          duration: 4000,
        });
        return;
      }

      store.setIsShuffling(true);
      store.setWorkoutGender(gender);

      // Shuffle animation delay
      await new Promise((r) => setTimeout(r, 1200));

      const deckId = selectedDeck
        ? String(selectedDeck.id)
        : `${category}-${difficulty}`;
      const equipment = readEquipmentProfile(guestMode);
      const historyKey = `${category}:${difficulty}:${gender}`;
      const excluded = store.excludedExercises;
      let deck = buildLocalDeck(
        deckId,
        // With exclusions, the whole deck: a short session's 2x can run dry
        Math.max(cardCount * 2, excluded.length ? 52 : 0),
        category,
        difficulty,
        gender,
        equipment,
        cardCount,
        recentWeights(loadDeckHistory(historyKey)),
      ); // build larger then filter, but keep modifier placement scoped to the real session length

      // Filter excluded exercises (keep Joker/Ace/King always)
      if (excluded.length > 0) {
        deck = deck.filter(
          (c) =>
            c.isJoker ||
            c.isAce ||
            c.isKing ||
            !excluded.includes(c.exerciseName),
        );
      }

      // Slice to requested card count after filtering
      const spare = deck.slice(cardCount);
      deck = deck.slice(0, cardCount);
      // The easy opening card may have been one of the excluded exercises
      if (difficulty === "Beginner") deck = easyFirstCard(deck, spare);

      // FILM MODE (?filmMode=1): rig the Advanced deck's opening two cards to
      // Pull-Up x10 then an Ace (which auto-doubles to Pull-Up x20 via the
      // existing Ace-resolves-from-previous-card logic in the store). Only
      // active when the query flag is present, so normal play is untouched.
      if (
        difficulty === "Advanced" &&
        new URLSearchParams(window.location.search).get("filmMode") === "1"
      ) {
        deck = rigFilmModePullupOpener(deck);
      }

      recordDeal(historyKey, deck);
      const actualCount = deck.length;
      store.setShuffledDeck(deck, actualCount);
      store.setWorkoutStartTime(Date.now());
      store.advanceDeck(); // Set first card
      store.setIsShuffling(false);

      navigate({ to: "/workout/session" });
    },
    [store, navigate],
  );

  const drawNextCard = useCallback(() => {
    store.setIsFlipping(true);
    setTimeout(() => {
      store.advanceDeck();
      store.setIsFlipping(false);
    }, 400);
  }, [store]);

  const goBackCard = useCallback(() => {
    store.setIsFlipping(true);
    setTimeout(() => {
      store.goBackCard();
      store.setIsFlipping(false);
    }, 300);
  }, [store]);

  const markSummary = useCallback(() => {
    store.setIsSummary(true);
  }, [store]);

  const dismissJoker = useCallback(() => {
    store.setJokerActive(false);
    store.setJokerChallenge(null);
  }, [store]);

  const resetWorkout = useCallback(() => {
    store.reset();
  }, [store]);

  const getWorkoutStats = useCallback(() => {
    const {
      workoutStartTime,
      deckIndex,
      totalCards,
      cardHistory,
      currentCard,
    } = store;
    const elapsedSeconds = workoutStartTime
      ? Math.floor((Date.now() - workoutStartTime) / 1000)
      : 0;
    const completedCards = Math.max(0, deckIndex + 1);
    const remainingCards = Math.max(0, totalCards - deckIndex - 1);
    const playedCards = currentCard
      ? [...cardHistory, currentCard]
      : cardHistory;
    // Same per-exercise-type formula (src/lib/calories.ts) the pre-workout
    // estimate on WorkoutSetupPage uses — computed from the cards actually
    // drawn so far, so this stays consistent through to the summary screen.
    const estimatedCalories = estimateSessionCalories(
      playedCards,
      elapsedSeconds,
      weightKg ?? undefined,
      age ?? undefined,
      heightCm ?? undefined,
    );
    return {
      elapsedSeconds,
      completedCards,
      remainingCards,
      estimatedCalories,
    };
  }, [store, weightKg, age, heightCm]);

  return {
    startWorkout,
    drawNextCard,
    goBackCard,
    cardHistoryLength: store.cardHistory.length,
    markSummary,
    dismissJoker,
    resetWorkout,
    getWorkoutStats,
    store,
  };
}
