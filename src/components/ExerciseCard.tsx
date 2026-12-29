import type React from "react";
import { useEffect, useRef, useState } from "react";
import {
  SUIT_CONFIG,
  type SuitKey,
  getSuitLabel,
  resolveExerciseIllustration,
} from "../data/exerciseAssets";
import { useOnboarding } from "../hooks/use-onboarding";
import type { WorkoutGender } from "../hooks/use-workout";
import { ExercisePicture } from "./ExercisePicture";
import { JokerComboGrid } from "./JokerComboGrid";

interface CardData {
  suit: string;
  rank: string;
  exercise: string;
  id?: string | bigint;
  videoUrl?: string;
  eachLeg?: boolean;
  eachSide?: boolean;
  holdSeconds?: number;
  specialInstruction?: string;
  imagePath?: string;
  illustrationComingSoon?: boolean;
  jokerComboList?: Array<{
    reps: number;
    exerciseName: string;
    eachLeg?: boolean;
    imagePath?: string;
  }>;
  deckCategory?: string;
}

interface SessionCardLocal {
  card: CardData;
  reps: number | bigint;
  isMod?: boolean;
}

interface ExerciseCardProps {
  sessionCard: SessionCardLocal;
  previousCard?: SessionCardLocal | null;
  isRevealed?: boolean;
  onReveal?: () => void;
  className?: string;
  /** Gender used to resolve exercise illustrations. If omitted, reads from
   * useOnboarding() (matching the WorkoutSetupPage pattern). */
  gender?: WorkoutGender;
}

function getDisplayExercise(
  sessionCard: SessionCardLocal,
  previousCard: SessionCardLocal | null | undefined,
  gender: WorkoutGender,
): { name: string; illustration: string } {
  const rank = sessionCard.card.rank;
  // Ace/King cards are resolved at draw time to the previous exercise (name
  // and picture), which stays right after going back through the history.
  if ((rank === "Ace" || rank === "King") && sessionCard.card.exercise) {
    const name = sessionCard.card.exercise;
    return {
      name,
      illustration:
        sessionCard.card.imagePath ?? resolveExerciseIllustration(name, gender),
    };
  }
  if ((rank === "Ace" || rank === "King") && previousCard) {
    const name = previousCard.card.exercise || "";
    // Prefer per-card imagePath if set on previous card
    const illustration = previousCard.card.imagePath
      ? previousCard.card.imagePath
      : resolveExerciseIllustration(name, gender);
    return { name, illustration };
  }
  const name = sessionCard.card.exercise || "";
  // Prefer per-card imagePath when set (Queen/hold cards need specific images)
  const illustration = sessionCard.card.imagePath
    ? sessionCard.card.imagePath
    : resolveExerciseIllustration(name, gender);
  return { name, illustration };
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  sessionCard,
  previousCard,
  isRevealed = true,
  onReveal,
  className = "",
  gender: genderProp,
}) => {
  // Prefer the explicit gender prop; fall back to onboarding (WorkoutSetupPage pattern).
  const onboardingGender = useOnboarding().gender;
  const gender: WorkoutGender = genderProp ?? onboardingGender;

  const [showFront, setShowFront] = useState(isRevealed);
  const [flipPhase, setFlipPhase] = useState<
    "idle" | "windup" | "flipping" | "landed"
  >(isRevealed ? "landed" : "idle");
  // Hand-authored per-card imagePath values occasionally 404 (typos, files
  // never uploaded). Falls back to the keyword-based resolver instead of
  // showing a broken image icon. Resets naturally since this whole
  // component remounts per card (keyed by card id in WorkoutSessionPage).
  const [illustrationFailed, setIllustrationFailed] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const divRef = useRef<HTMLDivElement>(null);

  const rank = sessionCard.card.rank || "";
  const isAce = rank === "Ace";
  const isKing = rank === "King";
  const isJoker = rank === "Joker" || sessionCard.card.suit === "Joker";
  const isSpecial = isAce || isKing || isJoker;

  useEffect(() => {
    if (isRevealed && !showFront) {
      // Phase 1: Wind-up (80ms)
      setFlipPhase("windup");
      const windupTimer = setTimeout(() => {
        // Phase 2: Flip
        setFlipPhase("flipping");
        const flipDuration = isSpecial ? 800 : 500;
        const landTimer = setTimeout(() => {
          setShowFront(true);
          setFlipPhase("landed");
        }, flipDuration);
        return () => clearTimeout(landTimer);
      }, 80);
      return () => clearTimeout(windupTimer);
    }
  }, [isRevealed, showFront, isSpecial]);

  const suit = sessionCard.card.suit as SuitKey;

  const _suitLabel = getSuitLabel(suit, sessionCard.card.deckCategory);

  const suitCfg = isJoker
    ? SUIT_CONFIG.Joker
    : (SUIT_CONFIG[suit] ?? SUIT_CONFIG.Hearts);

  const exercise = getDisplayExercise(sessionCard, previousCard, gender);
  // Only the modifiers keep a corner label; number ranks and Queens show just the suit.
  const displayValue = isAce ? "A" : isKing ? "K" : isJoker ? "\u2605" : "";

  // Build animation classes based on flip phase and card type
  const getFlipAnimationClass = () => {
    if (flipPhase === "windup") return "card-flip-windup";
    if (flipPhase === "flipping") {
      return isSpecial ? "card-flip-special-anim" : "card-flip-standard-anim";
    }
    if (flipPhase === "landed") {
      if (isAce) return "ace-glow-burst-anim";
      if (isKing) return "king-glow-burst-anim";
      if (isJoker) return "joker-glow-burst-anim";
      return "card-land-glow-anim";
    }
    return "";
  };

  const cardWrapper: React.CSSProperties = {
    width: "100%",
    height: "100%",
    borderRadius: "16px",
    overflow: "hidden",
    position: "relative",
    display: "flex",
    flexDirection: "column",
    userSelect: "none",
    transformStyle: "preserve-3d",
    willChange: flipPhase !== "idle" ? "transform" : "auto",
  };

  if (!showFront) {
    return (
      <button
        type="button"
        ref={buttonRef}
        className={`dark text-foreground ${className} ${getFlipAnimationClass()}`}
        style={{
          ...cardWrapper,
          cursor: "pointer",
          background: "oklch(0.10 0.015 var(--neutral-hue))",
          border: "none",
          padding: 0,
        }}
        onClick={onReveal}
        data-ocid="exercise-card"
      >
        <img
          src="/assets/exercises/backside_of_card.webp"
          alt="Card back"
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            borderRadius: "16px",
          }}
          onError={(e) => {
            const el = e.currentTarget;
            el.style.display = "none";
            const p = el.parentElement;
            if (p)
              p.style.background =
                "linear-gradient(160deg, oklch(0.10 0.015 var(--neutral-hue)) 0%, oklch(0.14 0.02 var(--neutral-hue)) 100%)";
          }}
        />
      </button>
    );
  }

  if (isJoker) {
    const exerciseName = sessionCard.card.exercise || "";
    const jokerComboList = sessionCard.card.jokerComboList ?? [];
    const jokerAccent = "oklch(var(--primary))";

    return (
      <div
        ref={divRef}
        className={`dark text-foreground ${className} ${getFlipAnimationClass()}`}
        style={{
          ...cardWrapper,
          background:
            "linear-gradient(160deg, oklch(0.08 0.02 var(--neutral-hue)) 0%, oklch(0.10 0.025 var(--neutral-hue)) 50%, oklch(0.08 0.025 var(--neutral-hue)) 100%)",
          border: `1.5px solid ${jokerAccent.replace(")", " / 0.5)").replace("oklch(", "oklch(")}`,
          boxShadow:
            "0 0 40px oklch(var(--primary-fill) / 0.4), 0 0 80px oklch(var(--primary-fill) / 0.15), 0 8px 32px oklch(0 0 0 / 0.8)",
        }}
        data-ocid="exercise-card"
      >
        {/* Joker expanding ring */}
        {flipPhase === "landed" && (
          <div
            className="joker-ring-anim"
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              zIndex: 20,
            }}
          >
            <div
              style={{
                width: "80px",
                height: "80px",
                borderRadius: "50%",
                border: `2px solid ${jokerAccent}`,
              }}
            />
          </div>
        )}
        <div
          className="flex items-center justify-between px-3 py-1.5 font-display text-lg font-black leading-none"
          style={{ color: jokerAccent }}
        >
          <span aria-hidden="true">{"\u2605"}</span>
          <span className="text-sm tracking-[0.2em]">JOKER</span>
          <span aria-hidden="true">{"\u2605"}</span>
        </div>
        <div className="min-h-0 flex-1 px-2 pb-2">
          {jokerComboList.length > 0 ? (
            <JokerComboGrid steps={jokerComboList} gender={gender} />
          ) : (
            <div
              className="h-full rounded-xl p-3"
              style={{ background: "oklch(0.98 0.005 70)" }}
            >
              <ExercisePicture
                src={
                  illustrationFailed
                    ? resolveExerciseIllustration(
                        exerciseName || "plank",
                        gender,
                      )
                    : (sessionCard.card.imagePath ??
                      resolveExerciseIllustration(
                        exerciseName || "plank",
                        gender,
                      ))
                }
                alt="Challenge"
                onError={() => setIllustrationFailed(true)}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  const accentColor = isAce
    ? "oklch(var(--prestige))"
    : isKing
      ? "oklch(0.78 0.04 var(--neutral-hue))"
      : suitCfg.accent;
  const glowColor = isAce
    ? "oklch(var(--prestige-fill) / 0.4)"
    : isKing
      ? "oklch(0.78 0.04 var(--neutral-hue) / 0.3)"
      : suitCfg.glowColor;

  return (
    <div
      ref={divRef}
      className={`dark text-foreground ${className} ${getFlipAnimationClass()}`}
      style={{
        ...cardWrapper,
        background: `linear-gradient(160deg, ${suitCfg.gradientFrom} 0%, ${suitCfg.gradientTo} 100%)`,
        border: `1.5px solid ${accentColor.replace(")", " / 0.27)").replace("oklch(", "oklch(")}`,
        boxShadow: `0 0 24px ${glowColor}, 0 8px 32px oklch(0 0 0 / 0.7), inset 0 1px 0 oklch(1 0 0 / 0.04)`,
      }}
      data-ocid="exercise-card"
    >
      {/* Shimmer sweep overlay on reveal */}
      {flipPhase === "landed" && <div className="card-shimmer-overlay" />}
      {isAce && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at center 30%, oklch(var(--prestige-fill) / 0.12) 0%, transparent 70%)",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
      )}
      {isKing && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at center 30%, oklch(0.78 0.04 var(--neutral-hue) / 0.08) 0%, transparent 70%)",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
      )}

      {/* Suit, modifier and logo: one slim row, the rest is picture */}
      <div
        className="relative z-[1] flex h-9 shrink-0 items-center justify-between px-3 font-display font-black leading-none"
        style={{ color: accentColor }}
      >
        <span className="text-lg">
          {displayValue} {suitCfg.symbol}
        </span>
        {(isAce || isKing) && (
          <span className="text-sm tracking-[0.1em]">
            {isAce ? "DOUBLE" : "HALF"}{" "}
            {sessionCard.card.holdSeconds ? "TIME" : "REPS"}
          </span>
        )}
        <img
          src="/assets/images/mbw-logo-white-icon.webp"
          alt="MBW"
          style={{
            width: "24px",
            height: "24px",
            objectFit: "contain",
            opacity: 0.6,
          }}
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      </div>

      {/* Exercise illustration — beige/cream card body per original design */}
      <div
        style={{
          flex: 1,
          margin: "0 8px 8px",
          borderRadius: "12px",
          overflow: "hidden",
          background:
            "radial-gradient(ellipse at 50% 40%, oklch(0.99 0.005 70) 0%, oklch(0.97 0.008 70) 60%, oklch(0.95 0.012 70) 100%)",
          border: `1px solid ${accentColor.replace(")", " / 0.13)").replace("oklch(", "oklch(")}`,
          boxShadow:
            "inset 0 2px 8px oklch(0 0 0 / 0.08), inset 0 0 0 1px oklch(1 0 0 / 0.6)",
          position: "relative",
          zIndex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "6px",
        }}
      >
        {sessionCard.card.illustrationComingSoon ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              textAlign: "center",
              padding: "12px",
            }}
          >
            <span style={{ fontSize: "26px", opacity: 0.5 }}>🎨</span>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: "oklch(0.35 0.01 var(--neutral-hue))",
              }}
            >
              Illustration coming soon
            </span>
          </div>
        ) : (
          <ExercisePicture
            src={
              illustrationFailed
                ? resolveExerciseIllustration(exercise.name, gender)
                : exercise.illustration
            }
            alt={exercise.name}
            onError={() => setIllustrationFailed(true)}
          />
        )}
      </div>
    </div>
  );
};

export default ExerciseCard;
