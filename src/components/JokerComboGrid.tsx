import { ExercisePicture } from "@/components/ExercisePicture";
import { resolveExerciseIllustration } from "@/data/exerciseAssets";
import {
  type JokerComboStep,
  type WorkoutGender,
  jokerStepAmount,
} from "@/hooks/use-workout";

/** The Joker's exercises: a big picture each, with its count and name under it. */
export function JokerComboGrid({
  steps,
  gender,
}: {
  steps: JokerComboStep[];
  gender: WorkoutGender;
}) {
  return (
    <ol className="grid h-full w-full grid-cols-2 auto-rows-fr gap-2 text-left">
      {steps.map((step, i) => (
        <li
          key={`${step.exerciseName}-${i}`}
          className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl"
          style={{ background: "oklch(0.98 0.005 70)" }}
        >
          <div className="min-h-0 flex-1 p-2">
            <ExercisePicture
              src={
                step.imagePath ??
                resolveExerciseIllustration(step.exerciseName, gender)
              }
              alt=""
            />
          </div>
          <p
            className="px-2 pb-2 font-display text-xs font-bold leading-tight"
            style={{ color: "oklch(0.2 0.01 var(--neutral-hue))" }}
          >
            <span className="text-base font-black">
              {jokerStepAmount(step)}
            </span>{" "}
            {step.exerciseName}
            {step.eachLeg && " (each leg)"}
          </p>
        </li>
      ))}
    </ol>
  );
}
