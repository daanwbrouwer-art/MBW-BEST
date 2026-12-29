import { JokerChallenge } from "@/backend";
import { JokerComboGrid } from "@/components/JokerComboGrid";
import { Button } from "@/components/ui/button";
import { useOnboarding } from "@/hooks/use-onboarding";
import type { WorkoutGender } from "@/hooks/use-workout";
import { cn } from "@/lib/utils";
import { JOKER_CHALLENGE_EMOJI, JOKER_CHALLENGE_LABEL } from "@/types/workout";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

interface JokerComboStep {
  reps: number;
  exerciseName: string;
  eachLeg?: boolean;
  imagePath?: string;
}

interface JokerOverlayProps {
  active: boolean;
  challenge: JokerChallenge | null;
  onDismiss: () => void;
  jokerComboList?: JokerComboStep[];
  /** Gender used to resolve per-exercise illustrations. If omitted, reads from
   * useOnboarding() (matching the ExerciseCard / WorkoutSetupPage pattern). */
  gender?: WorkoutGender;
}

function getChallengeSeconds(challenge: JokerChallenge | null): number {
  if (!challenge) return 30;
  if (challenge === JokerChallenge.DeadHang30) return 30;
  return 30;
}

export function JokerOverlay({
  active,
  challenge,
  onDismiss,
  jokerComboList,
  gender: genderProp,
}: JokerOverlayProps) {
  // Prefer the explicit gender prop; fall back to onboarding (ExerciseCard pattern).
  const onboardingGender = useOnboarding().gender;
  const gender: WorkoutGender = genderProp ?? onboardingGender;

  const isComboJoker = jokerComboList && jokerComboList.length > 0;
  const challengeKey: string = challenge ?? JokerChallenge.DeadHang30;
  const challengeLabel =
    JOKER_CHALLENGE_LABEL[challengeKey] ?? "Complete a challenge!";
  const challengeEmoji = JOKER_CHALLENGE_EMOJI[challengeKey] ?? "🏋️";
  const totalSeconds = isComboJoker ? 0 : getChallengeSeconds(challenge);

  const [countdown, setCountdown] = useState(totalSeconds);
  const [running, setRunning] = useState(false);
  const [flash, setFlash] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (active) {
      if (navigator.vibrate) navigator.vibrate([100, 50, 100, 50, 200]);
      setCountdown(totalSeconds);
      setRunning(false);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setRunning(false);
    }
  }, [active, totalSeconds]);

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(intervalRef.current!);
            setRunning(false);
            if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  const pct = totalSeconds > 0 ? countdown / totalSeconds : 0;
  const circumference = 2 * Math.PI * 44;
  const dashOffset = circumference * (1 - pct);

  function handleStart() {
    setFlash(true);
    setTimeout(() => setFlash(false), 200);
    setRunning(true);
  }

  function handleDone() {
    setFlash(true);
    setTimeout(() => {
      setFlash(false);
      onDismiss();
    }, 150);
  }

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.4, ease: [0.34, 1.56, 0.64, 1] }}
          // Scrollable overlay so the Continue button is always reachable,
          // even on small viewports with long combo lists.
          className="dark text-foreground fixed inset-0 z-50 flex flex-col items-center justify-start overflow-y-auto py-4"
          style={{
            background:
              "radial-gradient(ellipse at 50% 30%, oklch(0.2 0.07 var(--primary-h)) 0%, oklch(0.08 0.015 var(--neutral-hue)) 100%)",
          }}
          data-ocid="joker-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Joker challenge"
        >
          {/* Flash feedback layer */}
          {flash && (
            <div
              className="absolute inset-0 pointer-events-none z-10"
              style={{ background: "oklch(var(--primary-fill) / 0.15)" }}
            />
          )}

          {/* Expanding pulse rings */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {[0, 1, 2, 3].map((i) => (
              <motion.div
                key={i}
                className="absolute rounded-full"
                style={{ border: "1px solid oklch(var(--primary) / 0.3)" }}
                initial={{ width: 100, height: 100, opacity: 0.8 }}
                animate={{ width: 700, height: 700, opacity: 0 }}
                transition={{
                  duration: 2.8,
                  delay: i * 0.6,
                  repeat: Number.POSITIVE_INFINITY,
                  ease: "easeOut",
                }}
              />
            ))}
          </div>

          <motion.div
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{
              type: "spring",
              stiffness: 300,
              damping: 24,
              delay: 0.1,
            }}
            className={cn(
              "relative w-full text-center my-auto",
              isComboJoker ? "max-w-[430px] px-4" : "max-w-sm px-6",
            )}
          >
            {/* Header */}
            {!isComboJoker && (
              <motion.div
                animate={{ rotate: [0, -6, 6, -3, 0] }}
                transition={{ duration: 0.7, delay: 0.3 }}
                className="text-7xl mb-3 leading-none"
              >
                🃏
              </motion.div>
            )}

            <h2
              className={cn(
                "font-display font-black mb-1 tracking-tight",
                isComboJoker ? "text-4xl" : "text-6xl",
              )}
              style={{
                color: "oklch(var(--primary))",
                textShadow:
                  "0 0 30px oklch(var(--primary-fill) / 0.7), 0 0 60px oklch(var(--primary-fill) / 0.3)",
              }}
            >
              JOKER!
            </h2>
            <p className="text-muted-foreground font-body text-xs mb-4 uppercase tracking-[0.2em]">
              {isComboJoker
                ? "No rest between exercises"
                : "Wild Challenge Drawn"}
            </p>

            {/* Challenge card */}
            <div
              className={cn(
                "rounded-2xl mb-4 backdrop-blur-md border",
                isComboJoker ? "p-2" : "px-5 py-5",
              )}
              style={{
                background: "oklch(0.14 0.02 var(--neutral-hue) / 0.85)",
                borderColor: "oklch(var(--primary) / 0.35)",
                boxShadow:
                  "0 0 30px oklch(var(--primary-fill) / 0.12), inset 0 0 40px oklch(var(--primary-fill) / 0.04)",
              }}
            >
              {!isComboJoker && (
                <>
                  <div className="text-4xl mb-2">{challengeEmoji}</div>
                  <p className="font-display font-bold text-lg text-foreground mb-3 leading-snug">
                    {challengeLabel}
                  </p>
                </>
              )}

              {isComboJoker ? (
                <div className="h-[66dvh]">
                  <JokerComboGrid steps={jokerComboList!} gender={gender} />
                </div>
              ) : (
                /* Timer-based challenge */
                <div className="flex flex-col items-center mb-2">
                  <div className="relative w-28 h-28 mb-3">
                    <svg
                      className="w-full h-full -rotate-90"
                      viewBox="0 0 100 100"
                      role="img"
                      aria-label="Countdown timer"
                    >
                      <title>Countdown timer</title>
                      <circle
                        cx="50"
                        cy="50"
                        r="44"
                        fill="none"
                        stroke="oklch(0.26 0.01 var(--neutral-hue))"
                        strokeWidth="5"
                      />
                      <motion.circle
                        cx="50"
                        cy="50"
                        r="44"
                        fill="none"
                        stroke="oklch(var(--primary))"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        animate={{ strokeDashoffset: dashOffset }}
                        transition={{ duration: 0.9, ease: "easeOut" }}
                        style={{
                          filter:
                            "drop-shadow(0 0 8px oklch(var(--primary-fill) / 0.9)) drop-shadow(0 0 16px oklch(var(--primary-fill) / 0.4))",
                        }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display font-black text-4xl text-foreground tabular-nums leading-none">
                        {countdown}
                      </span>
                      <span className="text-xs text-muted-foreground font-body mt-0.5">
                        sec
                      </span>
                    </div>
                  </div>

                  {!running && countdown === totalSeconds && (
                    <Button
                      type="button"
                      onClick={handleStart}
                      className="font-display font-bold tracking-widest text-sm px-6"
                      style={{
                        background: "oklch(var(--primary-fill))",
                        color: "oklch(0.12 0.008 var(--neutral-hue))",
                        boxShadow: "0 0 20px oklch(var(--primary-fill) / 0.4)",
                      }}
                      data-ocid="joker-overlay.start_timer_button"
                    >
                      START CHALLENGE
                    </Button>
                  )}
                  {running && (
                    <p
                      className="text-xs font-display font-bold uppercase tracking-[0.2em] pulse-accent"
                      style={{
                        color: "oklch(var(--primary))",
                        textShadow: "0 0 10px oklch(var(--primary-fill) / 0.7)",
                      }}
                    >
                      Hold position!
                    </p>
                  )}
                  {!running && countdown === 0 && (
                    <p className="text-sm font-display font-bold uppercase tracking-wider text-primary">
                      ✓ Challenge complete!
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Continue / Done button — always reachable via overlay scroll */}
            <Button
              type="button"
              className="w-full font-display font-black text-base py-6 tracking-[0.15em] rounded-2xl"
              style={{
                background:
                  countdown === 0 || !running
                    ? "oklch(var(--primary-fill))"
                    : "oklch(0.26 0.01 var(--neutral-hue))",
                color:
                  countdown === 0 || !running
                    ? "oklch(0.12 0.008 var(--neutral-hue))"
                    : "oklch(0.55 0.008 var(--neutral-hue))",
                boxShadow:
                  countdown === 0 || !running
                    ? "0 0 30px oklch(var(--primary-fill) / 0.4)"
                    : "none",
              }}
              onClick={handleDone}
              data-ocid="joker-overlay.confirm_button"
            >
              {isComboJoker ? "CONTINUE" : "DONE · NEXT CARD"}
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
