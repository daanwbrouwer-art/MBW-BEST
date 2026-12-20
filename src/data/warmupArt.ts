import {
  COMING_SOON_ILLUSTRATION,
  resolveExerciseIllustration,
} from "@/data/exerciseAssets";
import type { WarmUpMove } from "@/data/warmups";

// Warm-up pictures: dedicated two-position art per gender, library art where it already fits.
// Per-gender fixes where the library's keyword match shows the wrong move (null = keep Coming Soon).
const ART_FIX: Record<"male" | "female", Record<string, string | null>> = {
  male: {
    "Incline Push-up": "/assets/exercises/male_ub_beg_incline_push_up.webp",
    "Lateral Lunge": "/assets/exercises/male_lateral_lunge.webp",
    "World's Greatest Stretch":
      "/assets/exercises/male_worlds_greatest_stretch.webp",
    "Scapular Push-up": "/assets/exercises/male_scapular_push_up.webp",
    "Ankle Circles + Calf Raise": "/assets/exercises/male_ankle_circles.webp",
    "Neck & Shoulder Rolls": "/assets/exercises/male_neck_shoulder_rolls.webp",
    "Arm Circles": "/assets/exercises/male_arm_circles.webp",
    "Elbow Circles & Forearm Turns":
      "/assets/exercises/male_elbow_circles.webp",
    "Wrist Prep": "/assets/exercises/male_wrist_prep.webp",
    "Open Book": "/assets/exercises/male_open_book.webp",
    "Leg Swings": "/assets/exercises/male_leg_swings.webp",
    "Hip Hinge": "/assets/exercises/male_hip_hinge.webp",
    "Cat-Cow": "/assets/exercises/male_cat_cow.webp",
    "Hip Circles": "/assets/exercises/male_hip_circles.webp",
  },
  female: {
    "Push-up to Downward Dog": "/assets/exercises/push up down dog.webp",
    "Neck & Shoulder Rolls":
      "/assets/exercises/female_neck_shoulder_rolls.webp",
    "Arm Circles": "/assets/exercises/female_arm_circles.webp",
    "Elbow Circles & Forearm Turns":
      "/assets/exercises/female_elbow_circles.webp",
    "Wrist Prep": "/assets/exercises/female_wrist_prep.webp",
    "Hip Circles": "/assets/exercises/female_hip_circles.webp",
    "Hip Hinge": "/assets/exercises/female_hip_hinge.webp",
    "Cat-Cow": "/assets/exercises/female_cat_cow.webp",
    "Knee Push-up": "/assets/exercises/female_knee_push_up.webp",
    "Bird Dog": "/assets/exercises/female_bird_dog.webp",
    "Prone Y-T-W": "/assets/exercises/female_prone_ytw.webp",
    "Scapular Push-up": "/assets/exercises/female_scapular_push_up.webp",
    "Ankle Circles + Calf Raise": "/assets/exercises/female_ankle_circles.webp",
    "Belly Breathing + Pelvic-Floor Lift":
      "/assets/exercises/female_belly_breathing.webp",
  },
};
export const cardImage = (move: WarmUpMove, gender: "male" | "female") => {
  const fix = ART_FIX[gender][move.name];
  if (fix !== undefined) return fix ?? COMING_SOON_ILLUSTRATION;
  return resolveExerciseIllustration(move.name, gender);
};
