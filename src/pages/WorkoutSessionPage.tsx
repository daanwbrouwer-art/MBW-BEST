import { ExerciseCard } from "@/components/ExerciseCard";
import { ExerciseInfoPanel } from "@/components/ExerciseInfoPanel";
import { JokerOverlay } from "@/components/JokerOverlay";
import { Logo } from "@/components/Logo";
import { ProgressBar } from "@/components/ProgressBar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { resolveExerciseIllustration } from "@/data/exerciseAssets";
import {
  getSuggestionsForOwned,
  ownedEquipment,
} from "@/data/equipmentMapping";
import { MAX_HOLD_SECONDS } from "@/lib/holdTime";
import { notify } from "@/lib/inAppNotifications";
import { useEquipmentTier } from "@/hooks/use-equipment-tier";
import { useExerciseInfo } from "@/hooks/use-exercise-info";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useTimer } from "@/hooks/use-timer";
import { useWorkout } from "@/hooks/use-workout";
import type { WorkoutGender } from "@/hooks/use-workout";
import { cn } from "@/lib/utils";
import { useSpokenCount, useVoiceToggle } from "@/lib/voiceCount";
import { useWorkoutStore } from "@/store/workout";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  needsWarmUp,
  WarmUpOverlay,
} from "@/components/CoachOverlays";
import { ModifierOverlay } from "../components/ModifierOverlay";

interface StatPillProps {
  icon: ReactNode;
  value: string;
  label: string;
  accent?: boolean;
}

function StatPill({ icon, value, label, accent }: StatPillProps) {
  return (
    <div className="flex flex-1 items-center gap-1.5 bg-card/70 rounded-xl px-2.5 py-2 border border-border/40 backdrop-blur-sm">
      <span
        className={cn(
          "shrink-0",
          accent ? "text-orange-400" : "text-muted-foreground",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <div className="font-display font-bold text-xs text-foreground leading-none tabular-nums select-none">
          {value}
        </div>
        <div className="text-xs text-ink/60 font-body uppercase tracking-wider mt-0.5">
          {label}
        </div>
      </div>
    </div>
  );
}

// ─── Pause Exercise Breakdown ───────────────────────────────────────────────
function PauseExerciseBreakdown() {
  const cardHistory = useWorkoutStore((s) => s.cardHistory);
  const currentCard = useWorkoutStore((s) => s.currentCard);

  // Aggregate all drawn cards (history + current)
  const allCards = currentCard
    ? [...cardHistory, currentCard]
    : [...cardHistory];

  // Sum reps per exercise (seconds for holds), skip Jokers
  const repMap = new Map<string, { amount: number; hold: boolean }>();
  for (const sc of allCards) {
    if (sc.card.suit === "Joker" || !sc.card.exercise) continue;
    const hold =
      typeof sc.card.holdSeconds === "number" && sc.card.holdSeconds > 0;
    const amount = hold ? (sc.card.holdSeconds ?? 0) : sc.reps;
    const prev = repMap.get(sc.card.exercise);
    repMap.set(sc.card.exercise, {
      amount: (prev?.amount ?? 0) + amount,
      hold: prev?.hold ?? hold,
    });
  }

  const rows = Array.from(repMap.entries()).sort(
    (a, b) => Number(a[1].hold) - Number(b[1].hold) || b[1].amount - a[1].amount,
  );

  if (rows.length === 0) return null;

  return (
    <div className="px-6 mb-5">
      <p
        className="font-display font-bold text-xs uppercase tracking-widest mb-3"
        style={{ color: "oklch(var(--t90) 0.008 var(--neutral-hue))" }}
      >
        Reps So Far
      </p>
      <div
        className="rounded-2xl overflow-hidden"
        style={{
          background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
          border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
        }}
        data-ocid="workout-session.pause_reps_list"
      >
        {rows.map(([name, { amount, hold }], i) => (
          <div
            key={name}
            className="flex items-center justify-between px-4 py-3"
            style={{
              borderBottom:
                i < rows.length - 1
                  ? "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)"
                  : "none",
            }}
            data-ocid={`workout-session.pause_reps.item.${i + 1}`}
          >
            <span className="font-body text-sm text-ink truncate flex-1 mr-3">
              {name}
            </span>
            <div className="flex items-baseline gap-1 shrink-0">
              <span
                className="font-display font-black text-base leading-none"
                style={{ color: "oklch(var(--primary))" }}
              >
                {amount}
              </span>
              <span
                className="font-body text-xs uppercase tracking-wide"
                style={{ color: "oklch(var(--t82) 0.008 var(--neutral-hue))" }}
              >
                {hold ? "sec" : "reps"}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function WorkoutSessionPage() {
  const navigate = useNavigate();
  const {
    currentCard,
    previousCard,
    isFlipping,
    jokerActive,
    jokerChallenge,
    deckIndex,
    totalCards,
    isSummary,
    shuffledDeck,
    infoPanelOpen,
    setInfoPanelOpen,
    selectedDifficulty,
  } = useWorkoutStore();
  const {
    drawNextCard,
    goBackCard,
    cardHistoryLength,
    markSummary,
    dismissJoker,
    resetWorkout,
    getWorkoutStats,
  } = useWorkout();

  const onboarding = useOnboarding();
  const onboardingGender = onboarding.gender;
  const gender: WorkoutGender = onboardingGender ?? "male";
  const { tier: equipmentTier } = useEquipmentTier();

  const [isPaused, setIsPaused] = useState(false);
  // Warm-up before hard decks, only on a fresh start (not a resumed workout).
  const [warmingUp, setWarmingUp] = useState(
    () =>
      needsWarmUp(selectedDifficulty) &&
      useWorkoutStore.getState().elapsedSeconds === 0,
  );
  const isActive = shuffledDeck.length > 0 && !isSummary;
  // The session clock continues from the saved training time when a workout
  // resumes (after a reload, or coming back from Home), instead of 00:00.
  // Paused time and Joker challenges never count; time in the background
  // (screen off between sets) counts up to 5 minutes per absence, see
  // useTimer.
  const [resumedSeconds] = useState(
    () => useWorkoutStore.getState().elapsedSeconds,
  );
  const { formatted, elapsed } = useTimer(
    // Warm-up time isn't training time; rest between cards is.
    isActive && !jokerActive && !isPaused && !warmingUp,
    resumedSeconds,
  );

  // Save the clock every 5 s, and whenever the app goes to the background,
  // is closed, or this screen unmounts, so a resume loses (almost) nothing.
  const elapsedRef = useRef(elapsed);
  elapsedRef.current = elapsed;
  useEffect(() => {
    if (isActive && elapsed > 0 && elapsed % 5 === 0) {
      useWorkoutStore.getState().recordElapsed(elapsed);
    }
  }, [elapsed, isActive]);
  useEffect(() => {
    if (!isActive) return;
    const save = () =>
      useWorkoutStore.getState().recordElapsed(elapsedRef.current);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [isActive]);
  useEffect(() => {
    if (isPaused) useWorkoutStore.getState().recordElapsed(elapsedRef.current);
  }, [isPaused]);
  // Escape closes the pause overlay (resumes), like its Resume button.
  useEffect(() => {
    if (!isPaused) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const sheetButtons = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          '[data-ocid="workout-session.pause_dialog"] button:not([disabled])',
        ),
      );
    // Move focus into the pause sheet (after it has rendered).
    const raf = requestAnimationFrame(() => sheetButtons()[0]?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // An alert dialog on top (e.g. Quit) handles its own keys.
      if (document.querySelector('[role="alertdialog"]')) return;
      if (e.key === "Escape") {
        setIsPaused(false);
        return;
      }
      if (e.key !== "Tab") return;
      // Keep Tab inside the sheet (it is aria-modal).
      const items = sheetButtons();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = items.some((el) => el === active);
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      // Back to whatever opened the pause sheet (e.g. the Pause button).
      if (opener?.isConnected) opener.focus();
    };
  }, [isPaused]);
  const [isAnimating, setIsAnimating] = useState(false);
  const [flashPress, setFlashPress] = useState(false);
  const [holdCountdown, setHoldCountdown] = useState(0);
  const [holdComplete, setHoldComplete] = useState(false);
  const [holdUpCount, setHoldUpCount] = useState(0);
  // Gates the hold/countdown timers behind an explicit "Start" tap, so
  // isometric-hold cards don't begin counting down the instant the card is
  // drawn — the user needs time to get into position first.
  const [holdStarted, setHoldStarted] = useState(false);
  const [modifierOverlay, setModifierOverlay] = useState<{
    visible: boolean;
    type: "ace" | "king" | null;
  }>({ visible: false, type: null });
  const [screenFlash, setScreenFlash] = useState<{
    active: boolean;
    type: "gold" | "blue" | "teal" | null;
  }>({ active: false, type: null });

  // Silently preload the next 2 cards' illustrations so they appear instantly
  // biome-ignore lint/correctness/useExhaustiveDependencies: deckIndex drives preload
  useEffect(() => {
    const preloadIndexes = [deckIndex + 1, deckIndex + 2];
    for (const idx of preloadIndexes) {
      const raw = shuffledDeck[idx];
      if (!raw) continue;
      // ACE/KING inherit the exercise from the current card
      const exerciseName =
        (raw.isAce || raw.isKing) && currentCard
          ? currentCard.card.exercise
          : raw.exerciseName;
      const src =
        (raw.isAce || raw.isKing ? undefined : raw.imagePath) ??
        resolveExerciseIllustration(exerciseName, gender);
      const img = new Image();
      img.src = src;
    }
  }, [deckIndex, gender]);

  const currentCardKey = currentCard
    ? `${currentCard.card.suit}-${currentCard.card.rank}-${currentCard.reps}`
    : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on card identity
  useEffect(() => {
    setHoldStarted(false);
  }, [currentCardKey]);

  // Any exercise with a hold target (Plank, Pike Hold, L-sit Hold, Superman
  // Hold, etc.) gets a live ticking countdown timer — not just Queen cards.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on card identity
  useEffect(() => {
    if (!currentCard) {
      setHoldCountdown(0);
      setHoldComplete(false);
      return;
    }
    const hasHoldTimer =
      typeof currentCard.card.holdSeconds === "number" &&
      currentCard.card.holdSeconds > 0;

    if (!hasHoldTimer) {
      setHoldCountdown(0);
      setHoldComplete(false);
      return;
    }

    const seconds = currentCard.card.holdSeconds ?? 0;
    setHoldCountdown(seconds);
    setHoldComplete(false);

    // Don't start counting down until paused/joker have cleared AND the user
    // has actively tapped Start — never auto-starts on card mount.
    if (isPaused || jokerActive || !holdStarted) return;

    const interval = setInterval(() => {
      setHoldCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setHoldComplete(true);
          if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [currentCardKey, isPaused, jokerActive, holdStarted]);

  // Freestanding Handstand Queen: running count-up timer (max hold attempt).
  // Replaces the rep counter with a live seconds counter that increments
  // every second until the user moves to the next card.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on card identity
  useEffect(() => {
    const isFreestandingHandstand =
      currentCard?.card.rank === "Queen" &&
      currentCard.card.exercise
        .toLowerCase()
        .includes("freestanding handstand");

    if (!isFreestandingHandstand) {
      setHoldUpCount(0);
      return;
    }

    setHoldUpCount(0);

    // Don't start counting until paused/joker have cleared AND the user has
    // actively tapped Start — never auto-starts on card mount.
    if (isPaused || jokerActive || !holdStarted) return;

    const interval = setInterval(() => {
      setHoldUpCount((prev) => Math.min(MAX_HOLD_SECONDS, prev + 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [currentCardKey, isPaused, jokerActive, holdStarted]);

  // Trigger screen flash + modifier overlay when Ace or King card is drawn
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional key-based trigger
  useEffect(() => {
    if (!currentCard) return;
    const rank = currentCard.card.rank;
    const isAce = rank === "Ace" || rank === "ACE";
    const isKing = rank === "King" || rank === "KING";
    const isJoker = rank === "Joker" || currentCard.card.suit === "Joker";

    if (isAce || isKing || isJoker) {
      // Trigger screen flash at flip start
      const flashType = isAce ? "gold" : isKing ? "blue" : "teal";
      setScreenFlash({ active: true, type: flashType });

      // Clear flash after animation
      const flashDuration = isJoker ? 450 : 350;
      const flashTimer = setTimeout(() => {
        setScreenFlash({ active: false, type: null });
      }, flashDuration);

      // For Ace/King, show modifier overlay after flash
      let modTimer: ReturnType<typeof setTimeout> | null = null;
      if (isAce || isKing) {
        const modType = isAce ? "ace" : "king";
        modTimer = setTimeout(() => {
          setModifierOverlay({ visible: true, type: modType });
        }, 400);
      }

      // Joker haptic: double-pulse pattern
      if (isJoker && navigator.vibrate) {
        navigator.vibrate([60, 40, 60]);
      }

      return () => {
        clearTimeout(flashTimer);
        if (modTimer) clearTimeout(modTimer);
      };
    }
  }, [currentCardKey]);

  // Redirect if no deck loaded
  useEffect(() => {
    if (shuffledDeck.length === 0 && !isSummary) {
      navigate({ to: "/home" });
    }
  }, [shuffledDeck.length, isSummary, navigate]);

  // Navigate to summary when done, with the final training time saved first
  // (the summary reads it).
  useEffect(() => {
    if (isSummary) {
      useWorkoutStore.getState().recordElapsed(elapsedRef.current);
      navigate({ to: "/workout/summary" });
    }
  }, [isSummary, navigate]);

  const stats = getWorkoutStats();
  const total = totalCards;
  const current = Math.max(0, deckIndex + 1);
  const remaining = stats.remainingCards;
  const calories = stats.estimatedCalories || Math.floor(elapsed * 0.12);
  const isWorkoutDone = remaining === 0 && current > 0;

  const isDisabled = isFlipping || isAnimating;

  const handleNext = () => {
    if (isDisabled) return;
    setFlashPress(true);
    if (navigator.vibrate) navigator.vibrate(50);
    setTimeout(() => setFlashPress(false), 200);

    if (isWorkoutDone) {
      markSummary();
      return;
    }
    setIsAnimating(true);
    setTimeout(() => setIsAnimating(false), 600);
    drawNextCard();
  };

  const handleDiscard = () => {
    resetWorkout();
    navigate({ to: "/home" });
  };

  // Ends the session early but routes through the normal summary flow
  // (same as finishing the full deck) so whatever cards were already
  // completed get saved to history/streak/achievements instead of
  // discarded — store state is left intact for WorkoutSummaryPage to read.
  const handleEndAndSave = () => {
    markSummary();
  };

  const hasProgress = cardHistoryLength > 0 || currentCard !== null;

  const repCount = currentCard ? currentCard.reps : 0;
  const exerciseName = currentCard?.card?.exercise ?? "";
  const isJoker =
    currentCard?.card?.rank === "Joker" || currentCard?.card?.suit === "Joker";

  // Any exercise with a hold target (e.g. Plank 30s, Pike Hold 20s, L-sit
  // Hold 15s) triggers the live countdown display path, not just Queens.
  const hasHoldTimer =
    typeof currentCard?.card.holdSeconds === "number" &&
    (currentCard?.card.holdSeconds ?? 0) > 0;

  // Freestanding Handstand Queen: max-hold attempt shown as a running count-up.
  const isFreestandingHandstand =
    currentCard?.card.rank === "Queen" &&
    exerciseName.toLowerCase().includes("freestanding handstand");

  const [voiceOn, toggleVoice] = useVoiceToggle();
  const timerRunning = holdStarted && !isPaused && !jokerActive;
  useSpokenCount(holdCountdown, voiceOn && timerRunning && hasHoldTimer, voiceOn && holdComplete);
  useSpokenCount(holdUpCount, voiceOn && timerRunning && isFreestandingHandstand, false);
  const voiceButton = (
    <button
      type="button"
      onClick={toggleVoice}
      aria-label={voiceOn ? "Stop counting out loud" : "Count seconds out loud"}
      aria-pressed={voiceOn}
      className="inline-flex items-center gap-1 text-xs font-body text-ink/60 uppercase tracking-widest mt-1 min-h-[24px]"
      data-ocid="workout-session.voice_toggle"
    >
      {voiceOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
      SECONDS
    </button>
  );

  // Equipment tip as a top banner (in-app notification) once per exercise
  // per workout, when the user's equipment fits it. Replaces the chips that
  // used to sit under the card and push the screen into scrolling.
  const equipmentTipsShown = useRef(new Set<string>());
  useEffect(() => {
    if (!currentCard || isJoker || isFlipping || isAnimating) return;
    if (!exerciseName) return;
    if (equipmentTipsShown.current.has(exerciseName)) return;
    // Tips are for Advanced and Pro decks only.
    if (!needsWarmUp(selectedDifficulty)) return;
    // Account tier or the onboarding answer, so guests get tips too.
    const owned = ownedEquipment(equipmentTier, onboarding.equipmentAccess);
    const tips = getSuggestionsForOwned(exerciseName, owned);
    if (tips.length === 0) return;
    equipmentTipsShown.current.add(exerciseName);
    notify({
      kind: "equipment",
      id: "equipment-tip",
      title: `Equipment tip: ${exerciseName}`,
      body: tips
        .map((t) => `${t.direction === "easier" ? "Easier" : "Harder"}: ${t.label}`)
        .join(" · "),
    });
  }, [
    currentCard,
    isJoker,
    isFlipping,
    isAnimating,
    exerciseName,
    equipmentTier,
    onboarding.equipmentAccess,
    selectedDifficulty,
  ]);

  // Fetch exercise info from backend
  const infoQuery = useExerciseInfo(infoPanelOpen ? exerciseName : null);
  const infoExercise = infoQuery.data;
  const infoLoading = infoQuery.isLoading;

  return (
    <div
      // Exactly one screen tall: the card shrinks to fit, so drawing cards
      // never needs scrolling.
      className="h-dvh bg-background flex flex-col max-w-[430px] mx-auto relative overflow-hidden"
      data-ocid="workout-session.page"
    >
      {/* Ambient background glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 70% 45% at 50% 0%, oklch(var(--a22) 0.04 var(--primary-h) / 0.18) 0%, transparent 65%), radial-gradient(ellipse 40% 30% at 50% 100%, oklch(var(--a18) 0.03 var(--primary-h) / 0.12) 0%, transparent 60%)",
        }}
      />

      {/* ── Header ── */}
      <header className="relative flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2 shrink-0">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="w-9 h-9 rounded-xl bg-card/60 border border-border/40 flex items-center justify-center text-ink/70 hover:text-ink transition-smooth"
              data-ocid="workout-session.quit_button"
              aria-label="Quit workout"
            >
              <X className="w-4 h-4" />
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent
            className="max-w-xs"
            data-ocid="workout-session.quit_dialog"
          >
            <AlertDialogHeader>
              <AlertDialogTitle className="font-display">
                End workout?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {hasProgress
                  ? "You can save the reps and cards you've already completed, or discard the whole session."
                  : "Are you sure you want to quit?"}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-col gap-2 sm:flex-col">
              <AlertDialogCancel data-ocid="workout-session.quit_cancel_button">
                Keep going
              </AlertDialogCancel>
              {hasProgress && (
                <AlertDialogAction
                  onClick={handleEndAndSave}
                  data-ocid="workout-session.quit_save_button"
                >
                  End &amp; Save Progress
                </AlertDialogAction>
              )}
              <AlertDialogAction
                onClick={handleDiscard}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                data-ocid="workout-session.quit_confirm_button"
              >
                {hasProgress ? "Discard Session" : "Quit"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Logo size="sm" />

        <button
          type="button"
          onClick={() => setIsPaused(true)}
          className="w-9 h-9 rounded-xl bg-card/60 border border-border/40 flex items-center justify-center text-ink/70 hover:text-ink transition-smooth"
          data-ocid="workout-session.pause_button"
          aria-label="Pause workout"
        >
          <Pause className="w-4 h-4" />
        </button>
      </header>

      {/* ── Stats bar ── */}
      <div className="relative px-5 pt-2 pb-3">
        <div
          className="flex items-center gap-2"
          data-ocid="workout-session.stats_bar"
        >
          <StatPill
            icon={<Clock className="w-3 h-3" />}
            value={formatted}
            label="TIME"
          />
          <StatPill
            icon={<Flame className="w-3 h-3" />}
            value={String(calories)}
            label="KCAL"
            accent
          />
          <StatPill
            icon={<CheckCircle2 className="w-3 h-3" />}
            value={`${current}/${total}`}
            label="CARDS"
          />
          {/* Info icon */}
          <button
            type="button"
            onClick={() => setInfoPanelOpen(true)}
            disabled={!currentCard || isJoker}
            className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center border border-border/40 bg-card/60 text-ink/60 hover:text-ink hover:border-primary/50 hover:bg-card/80 transition-colors duration-200 disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Exercise info"
            data-ocid="workout-session.exercise_info_button"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── Progress bar ── */}
      <div className="px-5 pb-4">
        <ProgressBar
          current={current}
          total={total}
          label={`CARD ${current} OF ${total}`}
        />
      </div>

      {/* ── HERO CARD AREA ── */}
      <div
        className="relative flex-1 min-h-0 px-4 flex flex-col justify-center"
      >
        <motion.div
          animate={{ x: infoPanelOpen ? "-18%" : 0 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="w-full h-full flex items-center justify-center"
        >
          <AnimatePresence mode="wait">
            {isFlipping || isAnimating ? (
              <motion.div
                key="flipping"
                initial={{ opacity: 0.8, scale: 0.96, rotateY: -60 }}
                animate={{ opacity: 1, scale: 1, rotateY: 0 }}
                exit={{ opacity: 0, scale: 0.96, rotateY: 60 }}
                transition={{ duration: 0.35, ease: [0.34, 1.56, 0.64, 1] }}
                className="card-fit rounded-[20px] border border-border/40 bg-card/40 flex items-center justify-center"
                style={{ aspectRatio: "2.5/3.5", willChange: "transform" }}
                data-ocid="workout-session.loading_state"
              >
                <div className="flex flex-col items-center gap-4">
                  <div className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  <p className="text-xs text-ink/60 font-body uppercase tracking-widest">
                    Drawing card...
                  </p>
                </div>
              </motion.div>
            ) : currentCard ? (
              <ExerciseCard
                key={`${currentCard.card.id}-${current}`}
                sessionCard={currentCard}
                previousCard={previousCard}
                gender={gender}
                className="card-hero card-fit"
              />
            ) : (
              <div
                className="card-fit rounded-[20px] border border-border/40 bg-card/20 flex items-center justify-center"
                style={{ aspectRatio: "2.5/3.5" }}
                data-ocid="workout-session.empty_state"
              >
                <p className="text-ink/50 font-body text-sm">
                  Loading deck...
                </p>
              </div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* ── Exercise info strip below card ── */}
      {currentCard && !isFlipping && !isAnimating && (
        <motion.div
          key={`info-${currentCard.card.id}-${current}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.2 }}
          className="px-5 pt-2 pb-3 flex items-end justify-between"
        >
          <div className="min-w-0 flex-1 mr-4">
            <p className="text-xs font-body text-ink/60 uppercase tracking-widest mb-1">
              {isJoker ? "CHALLENGE" : "EXERCISE"}
            </p>
            <h2 className="font-display font-bold text-2xl text-foreground uppercase tracking-wide leading-tight line-clamp-2 break-words">
              {exerciseName}
            </h2>
          </div>
          {!isJoker && (
            <div className="text-right shrink-0">
              {(isFreestandingHandstand || hasHoldTimer) && !holdStarted ? (
                <div
                  className="text-right"
                  data-ocid="workout-session.hold_start_prompt"
                >
                  <div className="text-xs font-body text-ink/60 uppercase tracking-widest mb-1.5">
                    Ready for {exerciseName}?
                  </div>
                  <Button
                    className="h-9 px-4 font-display font-black text-xs tracking-[0.12em] rounded-xl uppercase"
                    onClick={() => setHoldStarted(true)}
                    data-ocid="workout-session.hold_start_button"
                  >
                    <Play className="w-3.5 h-3.5 mr-1.5" />
                    Start
                  </Button>
                </div>
              ) : isFreestandingHandstand ? (
                <div
                  className="text-right"
                  data-ocid="workout-session.hold_up_timer"
                >
                  <div className="font-display font-black text-5xl text-primary leading-none text-shadow-glow tabular-nums">
                    {holdUpCount}
                  </div>
                  {voiceButton}
                </div>
              ) : hasHoldTimer ? (
                <div
                  className="text-right"
                  data-ocid="workout-session.hold_timer"
                >
                  {holdComplete ? (
                    <div className="font-display font-black text-3xl text-primary leading-none tabular-nums text-shadow-glow">
                      Hold complete!
                    </div>
                  ) : (
                    <>
                      <div className="font-display font-black text-5xl text-primary leading-none text-shadow-glow tabular-nums">
                        {holdCountdown}
                      </div>
                      {voiceButton}
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="font-display font-black text-5xl text-primary leading-none text-shadow-glow tabular-nums">
                    {repCount}
                  </div>
                  <div className="text-xs font-body text-ink/60 uppercase tracking-widest mt-1">
                    REPS
                  </div>
                </>
              )}
            </div>
          )}
        </motion.div>
      )}

      {/* Remaining label */}
      {remaining > 0 && !isFlipping && !isAnimating && (
        <p className="text-center text-xs font-body text-ink/60 uppercase tracking-widest pb-2">
          {remaining} card{remaining !== 1 ? "s" : ""} remaining
        </p>
      )}

      {/* ── NEXT CARD button ── */}
      <div
        className="px-4 pt-1 relative flex flex-col gap-2 shrink-0"
        style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}
      >
        <motion.div
          whileTap={{ scale: 0.97 }}
          whileHover={{ scale: 1.01 }}
          animate={flashPress ? { scale: [1, 0.97, 1.02, 1] } : {}}
          transition={{ duration: 0.25 }}
        >
          <Button
            className={cn(
              "w-full font-display font-black text-xl tracking-[0.15em] rounded-2xl uppercase transition-all duration-200",
              "h-14 shadow-[0_0_40px_oklch(var(--primary-fill)/0.35),0_4px_20px_oklch(0_0_0/0.4)]",
              !isDisabled &&
                "hover:shadow-[0_0_60px_oklch(var(--primary-fill)/0.55),0_6px_24px_oklch(0_0_0/0.45)]",
            )}
            onClick={handleNext}
            disabled={isDisabled}
            data-ocid="workout-session.next_card_button"
          >
            {isWorkoutDone ? (
              <span className="flex items-center gap-2">
                FINISH WORKOUT
                <ChevronRight className="w-5 h-5" />
              </span>
            ) : (
              <span className="flex items-center gap-2">
                NEXT CARD
                <ChevronRight className="w-5 h-5" />
              </span>
            )}
          </Button>
        </motion.div>

        {/* ── BACK button ── */}
        <motion.div whileTap={{ scale: 0.96 }} transition={{ duration: 0.2 }}>
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "w-full h-10 rounded-xl font-display font-bold text-sm tracking-[0.1em] uppercase transition-all duration-200",
              "border border-border/30 bg-card/40",
              cardHistoryLength === 0 || isDisabled
                ? "opacity-30 cursor-not-allowed"
                : "hover:bg-card/70 hover:border-border/60 text-ink/70 hover:text-ink",
            )}
            onClick={() => {
              if (cardHistoryLength === 0 || isDisabled) return;
              if (navigator.vibrate) navigator.vibrate(30);
              goBackCard();
            }}
            disabled={cardHistoryLength === 0 || isDisabled}
            data-ocid="workout-session.back_card_button"
          >
            <span className="flex items-center gap-1.5">
              <ArrowLeft className="w-4 h-4" />
              PREVIOUS CARD
            </span>
          </Button>
        </motion.div>
      </div>

      {/* Screen flash overlay — triggered at card flip start for special cards */}
      {screenFlash.active && screenFlash.type && (
        <div
          className={`fixed inset-0 z-[100] pointer-events-none ${
            screenFlash.type === "gold"
              ? "screen-flash-gold-anim"
              : screenFlash.type === "blue"
                ? "screen-flash-blue-anim"
                : "screen-flash-teal-anim"
          }`}
          style={{
            background:
              screenFlash.type === "gold"
                ? "oklch(var(--prestige-fill))"
                : screenFlash.type === "blue"
                  ? "oklch(var(--pulse-fill))"
                  : "oklch(var(--primary-fill))",
          }}
          aria-hidden="true"
        />
      )}

      {/* ── Exercise Info Panel ── */}
      <ExerciseInfoPanel
        open={infoPanelOpen && !isJoker}
        exercise={infoExercise}
        loading={infoLoading}
        exerciseName={exerciseName}
        difficulty={selectedDifficulty ?? undefined}
        onClose={() => setInfoPanelOpen(false)}
      />

      <JokerOverlay
        active={jokerActive}
        challenge={jokerChallenge}
        onDismiss={dismissJoker}
        jokerComboList={currentCard?.card.jokerComboList}
      />
      <ModifierOverlay
        type={modifierOverlay.type}
        visible={modifierOverlay.visible}
        exerciseName={exerciseName}
        finalReps={hasHoldTimer ? (currentCard?.card.holdSeconds ?? 0) : repCount}
        isHold={hasHoldTimer}
        onDismiss={() => setModifierOverlay({ visible: false, type: null })}
      />

      {warmingUp && <WarmUpOverlay onDone={() => setWarmingUp(false)} />}

      {/* ── Pause Modal ── */}
      <AnimatePresence>
        {isPaused && (
          <>
            <motion.div
              key="pause-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 z-50"
              style={{ background: "oklch(0 0 0 / 0.8)" }}
              aria-hidden="true"
            />
            <motion.div
              key="pause-modal"
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.95 }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-x-0 bottom-0 z-50 max-w-[430px] mx-auto rounded-t-3xl overflow-hidden flex flex-col"
              style={{
                // Never taller than the screen: the stats and the per-exercise
                // list scroll inside, the title and buttons stay visible.
                maxHeight: "calc(100dvh - 12px)",
                background: "oklch(var(--s14) 0.012 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.6)",
                borderBottom: "none",
                boxShadow: "0 -16px 60px oklch(0 0 0 / calc(0.55 * var(--shade)))",
              }}
              data-ocid="workout-session.pause_dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Workout paused"
            >
              {/* Handle */}
              <div className="flex justify-center pt-3 pb-1">
                <div
                  className="w-9 h-1 rounded-full"
                  style={{
                    background: "oklch(var(--s36) 0.01 var(--neutral-hue) / 0.7)",
                  }}
                />
              </div>

              {/* Title */}
              <div className="flex items-center justify-between px-6 pt-2 pb-4">
                <div>
                  <p
                    className="text-xs font-display font-bold tracking-[0.22em] uppercase mb-0.5"
                    style={{ color: "oklch(var(--primary))" }}
                  >
                    Paused
                  </p>
                  <h2 className="font-display font-black text-xl text-foreground tracking-tight">
                    Workout Summary
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPaused(false)}
                  className="w-9 h-9 rounded-xl flex items-center justify-center transition-smooth text-ink/70 hover:text-ink"
                  style={{
                    background: "oklch(var(--s20) 0.01 var(--neutral-hue))",
                    border:
                      "1px solid oklch(var(--b30) 0.01 var(--neutral-hue) / 0.5)",
                  }}
                  aria-label="Close pause menu"
                  data-ocid="workout-session.pause_close_button"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Divider */}
              <div
                className="mx-6 h-px mb-5"
                style={{
                  background: "oklch(var(--s26) 0.01 var(--neutral-hue) / 0.5)",
                }}
              />

              <div className="flex-1 min-h-0 overflow-y-auto">
              {/* Stats grid */}
              <div className="px-6 grid grid-cols-2 gap-3 mb-5">
                {/* Time */}
                <div
                  className="rounded-2xl p-4"
                  style={{
                    background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                    border:
                      "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <Clock className="w-3.5 h-3.5 text-ink/60" />
                    <span className="text-xs font-body uppercase tracking-wider text-ink/70">
                      Elapsed
                    </span>
                  </div>
                  <p className="font-display font-black text-2xl text-foreground tabular-nums">
                    {formatted}
                  </p>
                </div>
                {/* Cards */}
                <div
                  className="rounded-2xl p-4"
                  style={{
                    background: "oklch(var(--a17) 0.015 var(--primary-h) / 0.4)",
                    border: "1px solid oklch(var(--primary) / 0.35)",
                    boxShadow: "0 0 20px oklch(var(--primary-fill) / 0.12)",
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <CheckCircle2
                      className="w-3.5 h-3.5"
                      style={{ color: "oklch(var(--primary))" }}
                    />
                    <span className="text-xs font-body uppercase tracking-wider text-ink/70">
                      Progress
                    </span>
                  </div>
                  <p className="font-display font-black text-2xl text-foreground tabular-nums">
                    {current}
                    <span className="text-ink/50 text-base">/{total}</span>
                  </p>
                </div>
                {/* Remaining */}
                <div
                  className="rounded-2xl p-4"
                  style={{
                    background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                    border:
                      "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <ArrowLeft className="w-3.5 h-3.5 text-ink/60" />
                    <span className="text-xs font-body uppercase tracking-wider text-ink/70">
                      Remaining
                    </span>
                  </div>
                  <p className="font-display font-black text-2xl text-foreground tabular-nums">
                    {remaining}
                  </p>
                </div>
                {/* Calories */}
                <div
                  className="rounded-2xl p-4"
                  style={{
                    background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                    border:
                      "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <Flame className="w-3.5 h-3.5 text-orange-400" />
                    <span className="text-xs font-body uppercase tracking-wider text-ink/70">
                      Calories
                    </span>
                  </div>
                  <p className="font-display font-black text-2xl text-foreground tabular-nums">
                    {calories}
                  </p>
                </div>
              </div>

              {/* Per-exercise breakdown */}
              <PauseExerciseBreakdown />
              </div>

              {/* Action buttons */}
              <div
                className="px-6 pt-3 flex flex-col gap-3 shrink-0"
                style={{
                  paddingBottom: "calc(20px + env(safe-area-inset-bottom))",
                }}
              >
                <Button
                  className="w-full h-12 font-display font-black text-base tracking-[0.12em] rounded-2xl"
                  style={{ boxShadow: "0 0 28px oklch(var(--primary-fill) / 0.3)" }}
                  onClick={() => setIsPaused(false)}
                  data-ocid="workout-session.pause_resume_button"
                >
                  <Play className="w-4 h-4 mr-2" />
                  RESUME WORKOUT
                </Button>
                <Button
                  variant="ghost"
                  className="w-full h-11 rounded-2xl font-display font-bold text-sm border border-destructive/30 text-destructive hover:bg-destructive/10 hover:border-destructive/50 transition-smooth"
                  onClick={() => {
                    setIsPaused(false);
                    handleEndAndSave();
                  }}
                  data-ocid="workout-session.pause_end_button"
                >
                  End Workout &amp; Save Progress
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
