import { Button } from "@/components/ui/button";
import {
  COMING_SOON_ILLUSTRATION,
  resolveExerciseIllustration,
} from "@/data/exerciseAssets";
import { WARM_UPS, WARM_UP_TIPS, type WarmUpMove } from "@/data/warmups";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useWorkoutStore } from "@/store/workout";
import { DECK_CATEGORY_LABEL, type DeckCategory } from "@/types/workout";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Flame,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

// Free for everyone: no tier or paywall checks on this page.
type Phase = "choose" | "before" | "cards" | "after";

const CATEGORIES: DeckCategory[] = [
  "UpperBody",
  "LowerBody",
  "Core",
  "FullBody",
];

// shortcut: test preview with the exercise library's art; swap in the dedicated warm-up pictures once they are approved.
// Per-gender fixes where the library's keyword match shows the wrong move (null = keep Coming Soon).
const ART_FIX: Record<"male" | "female", Record<string, string | null>> = {
  male: {
    "Incline Push-up": "/assets/exercises/male_ub_beg_incline_push_up.webp",
    "Lateral Lunge": "/assets/exercises/male_lateral_lunge.webp",
    "World's Greatest Stretch": "/assets/exercises/male_worlds_greatest_stretch.webp",
    "Scapular Push-up": "/assets/exercises/male_scapular_push_up.webp",
    "Ankle Circles + Calf Raise": "/assets/exercises/male_ankle_circles.webp",
    "Neck & Shoulder Rolls": "/assets/exercises/male_neck_shoulder_rolls.webp",
    "Arm Circles": "/assets/exercises/male_arm_circles.webp",
    "Elbow Circles & Forearm Turns": "/assets/exercises/male_elbow_circles.webp",
  },
  female: {
    "Push-up to Downward Dog": "/assets/exercises/push up down dog.webp",
    "Hip Hinge": null, // the library picture has a solid black background
  },
};
const cardImage = (move: WarmUpMove, gender: "male" | "female") => {
  const fix = ART_FIX[gender][move.name];
  if (fix !== undefined) return fix ?? COMING_SOON_ILLUSTRATION;
  return resolveExerciseIllustration(move.name, gender);
};
export default function WarmUpPage() {
  const navigate = useNavigate();
  const { selectedCategory, selectedDifficulty, setSelectedCategory } =
    useWorkoutStore();
  const gender = useOnboarding().gender === "female" ? "female" : "male";
  const [category, setCategory] = useState<DeckCategory | null>(
    selectedCategory,
  );
  const [phase, setPhase] = useState<Phase>("choose");
  const [open, setOpen] = useState<number | null>(null);

  const moves = category ? WARM_UPS[category][gender] : [];
  const tips = category ? WARM_UP_TIPS[category] : null;

  const startDeck = () => {
    if (category && category !== selectedCategory)
      setSelectedCategory(category);
    navigate({ to: selectedDifficulty ? "/workout/setup" : "/decks" });
  };

  const back = () => {
    if (phase === "choose") return navigate({ to: "/home" });
    setPhase(
      phase === "after" ? "cards" : phase === "cards" ? "before" : "choose",
    );
  };

  return (
    <div
      className="min-h-dvh bg-background flex flex-col max-w-[430px] mx-auto"
      data-ocid="warm-up.page"
    >
      <header className="flex items-center gap-3 px-5 pt-12 pb-5">
        <button
          type="button"
          onClick={back}
          className="w-10 h-10 rounded-xl bg-card border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary transition-smooth"
          aria-label="Go back"
          data-ocid="warm-up.back_button"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="font-display font-black text-xl text-foreground tracking-tight">
            Warm Up
          </h1>
          {category && phase !== "choose" && (
            <p className="text-xs text-muted-foreground font-body truncate">
              {DECK_CATEGORY_LABEL[category]} · {moves.length} moves · head to
              toe
            </p>
          )}
        </div>
      </header>

      {phase === "choose" && (
        <section className="px-5 flex flex-col gap-3 flex-1">
          <h2 className="font-display font-black text-2xl text-foreground">
            What do you want to warm up for?
          </h2>
          <p className="text-sm text-muted-foreground font-body mb-2">
            Pick today's training and get a warm-up made for it.
          </p>
          {CATEGORIES.map((c) => {
            const active = c === category;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className="w-full text-left rounded-2xl border p-4 transition-smooth"
                style={{
                  borderColor: active
                    ? "oklch(var(--primary))"
                    : "oklch(0.30 0.01 var(--neutral-hue) / 0.6)",
                  background: active
                    ? "oklch(var(--primary) / 0.12)"
                    : "oklch(var(--card))",
                }}
                aria-pressed={active}
                data-ocid={`warm-up.category.${c}`}
              >
                <p className="font-display font-black text-lg text-foreground">
                  {DECK_CATEGORY_LABEL[c]}
                </p>
                <p className="text-xs text-muted-foreground font-body">
                  {WARM_UPS[c][gender].length} moves · no equipment
                </p>
              </button>
            );
          })}
          <div className="mt-auto pb-10 pt-4">
            <Button
              className="w-full h-14 font-display font-black text-lg tracking-widest rounded-2xl"
              disabled={!category}
              onClick={() => setPhase("before")}
              data-ocid="warm-up.continue_button"
            >
              <Flame className="w-5 h-5 mr-2" />
              WARM UP
            </Button>
          </div>
        </section>
      )}

      {phase === "before" && (
        <section className="px-5 flex flex-col gap-5 flex-1 font-body text-sm text-foreground">
          {tips && category && (
            <Tip
              title={`What this ${DECK_CATEGORY_LABEL[category]} warm-up prepares`}
            >
              {tips.prepares}
            </Tip>
          )}
          <Tip title="How">
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Easy effort: you should be able to talk. The warm-up prepares
                you; it shouldn't tire you.
              </li>
              <li>
                Move, don't hold: start small and slow, then go bigger and
                faster.
              </li>
              <li>
                Sharp or stabbing pain means stop. Feeling warm and slightly out
                of breath means it's working.
              </li>
            </ul>
          </Tip>
          {tips && (
            <Tip title={tips.focus[gender].title}>
              {tips.focus[gender].text}
            </Tip>
          )}
          <div className="mt-auto pb-10 pt-2">
            <Button
              className="w-full h-14 font-display font-black text-lg tracking-widest rounded-2xl"
              onClick={() => setPhase("cards")}
              data-ocid="warm-up.start_button"
            >
              SHOW MY WARM-UP
            </Button>
          </div>
        </section>
      )}

      {phase === "cards" && (
        <section className="px-5 flex flex-col gap-3 flex-1 pb-10">
          <p className="text-xs text-muted-foreground font-body mb-1">
            Tap a card to see it big and read how to do it.
          </p>
          {moves.map((m, i) => (
            <button
              key={`${m.name}-${i}`}
              type="button"
              onClick={() => setOpen(i)}
              className="w-full text-left rounded-2xl bg-card border border-border/60 overflow-hidden active:scale-[0.99] transition-smooth"
              data-ocid={`warm-up.card.${i}`}
            >
              <div className="relative bg-white aspect-[3/2]">
                <img
                  src={cardImage(m, gender)}
                  alt=""
                  className="w-full h-full object-contain"
                />
                <span
                  className="absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center font-display font-black text-xs"
                  style={{
                    background: "oklch(var(--primary))",
                    color: "oklch(0.08 0.005 var(--neutral-hue))",
                  }}
                >
                  {i + 1}
                </span>
              </div>
              <div className="p-4">
                <p className="font-display font-black text-base text-foreground leading-tight">
                  {m.name}
                </p>
                <p
                  className="font-display font-bold text-xs mt-0.5"
                  style={{ color: "oklch(var(--primary))" }}
                >
                  {m.dose}
                </p>
                <p className="text-sm text-muted-foreground font-body mt-2 leading-snug">
                  {m.steps[0]}
                </p>
              </div>
            </button>
          ))}
          <Button
            className="w-full h-14 mt-3 font-display font-black text-lg tracking-widest rounded-2xl"
            onClick={() => setPhase("after")}
            data-ocid="warm-up.done_button"
          >
            I'M WARMED UP
          </Button>
        </section>
      )}

      {phase === "after" && (
        <section className="px-5 flex flex-col gap-5 flex-1 font-body text-sm text-foreground">
          <Tip title="You're ready. Start now.">
            The warm-up effect fades fast: most of it is gone within 15 minutes.
            Start your deck within the next few minutes.
          </Tip>
          {tips && category && (
            <Tip title={`${DECK_CATEGORY_LABEL[category]} tips`}>
              <ul className="list-disc pl-5 space-y-1">
                {tips.training.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </Tip>
          )}
          <div className="mt-auto pb-10 pt-2">
            <Button
              className="w-full h-14 font-display font-black text-lg tracking-widest rounded-2xl"
              onClick={startDeck}
              data-ocid="warm-up.start_deck_button"
            >
              <Zap className="w-5 h-5 mr-2" />
              START YOUR DECK
            </Button>
          </div>
        </section>
      )}

      <AnimatePresence>
        {open !== null && moves[open] && (
          <CardViewer
            move={moves[open]}
            gender={gender}
            index={open}
            total={moves.length}
            onClose={() => setOpen(null)}
            onGo={(i) => setOpen(i)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Full-screen card: picture ¾ + text ¼; tap the text → ½ + ½; tap the picture → back to ¾ + ¼. */
export function CardViewer({
  move,
  gender,
  index,
  total,
  onClose,
  onGo,
}: {
  move: WarmUpMove;
  gender: "male" | "female";
  index: number;
  total: number;
  onClose: () => void;
  onGo: (i: number) => void;
}) {
  const [textOpen, setTextOpen] = useState(false);
  const go = (i: number) => {
    setTextOpen(false);
    onGo(i);
  };

  return (
    <motion.dialog
      open
      aria-modal="true"
      aria-label={move.name}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-50 m-0 mx-auto p-0 border-0 w-full h-full max-h-none max-w-[430px] bg-background text-foreground flex flex-col"
      data-ocid="warm-up.viewer"
    >
      <div className="flex items-center justify-between px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-2 shrink-0">
        <span className="text-xs text-muted-foreground font-body">
          {index + 1} / {total}
        </span>
        <div className="flex items-center gap-2">
          <IconBtn
            label="Previous move"
            onClick={() => go(index - 1)}
            disabled={index === 0}
          >
            <ChevronLeft className="w-5 h-5" />
          </IconBtn>
          <IconBtn
            label="Next move"
            onClick={() => go(index + 1)}
            disabled={index === total - 1}
          >
            <ChevronRight className="w-5 h-5" />
          </IconBtn>
          <IconBtn label="Close" onClick={onClose}>
            <X className="w-5 h-5" />
          </IconBtn>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setTextOpen(false)}
        className="mx-4 min-h-0 rounded-2xl bg-white overflow-hidden transition-all duration-300 ease-out"
        style={{ flex: textOpen ? "2 1 0%" : "3 1 0%" }}
        aria-label="Show the picture bigger"
        data-ocid="warm-up.viewer.picture"
      >
        <img
          src={cardImage(move, gender)}
          alt={move.name}
          className="w-full h-full object-contain"
        />
      </button>

      <button
        type="button"
        onClick={() => setTextOpen(true)}
        className="relative text-left px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] transition-all duration-300 ease-out min-h-0"
        style={{
          flex: textOpen ? "2 1 0%" : "1 1 0%",
          overflowY: textOpen ? "auto" : "hidden",
        }}
        aria-expanded={textOpen}
        aria-label={
          textOpen ? `How to do ${move.name}` : `Read how to do ${move.name}`
        }
        data-ocid="warm-up.viewer.text"
      >
        <p className="font-display font-black text-xl text-foreground leading-tight">
          {move.name}
        </p>
        <p
          className="font-display font-bold text-sm mt-0.5"
          style={{ color: "oklch(var(--primary))" }}
        >
          {move.dose}
        </p>
        <ol className="mt-3 space-y-2 text-sm font-body text-foreground/90 leading-snug list-decimal pl-5">
          {move.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        {!textOpen && (
          <span
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 flex items-end justify-center pb-2 text-xs font-display font-bold tracking-widest"
            style={{
              background:
                "linear-gradient(to bottom, transparent, oklch(var(--background)) 70%)",
              color: "oklch(var(--primary))",
            }}
          >
            TAP TO READ MORE
          </span>
        )}
      </button>
    </motion.dialog>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="w-10 h-10 rounded-xl bg-card border border-border/60 flex items-center justify-center text-foreground disabled:opacity-30 transition-smooth"
    >
      {children}
    </button>
  );
}

function Tip({
  title,
  children,
}: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-card border border-border/60 p-4">
      <p
        className="font-display font-black text-base mb-1.5"
        style={{ color: "oklch(var(--primary))" }}
      >
        {title}
      </p>
      <div className="text-muted-foreground leading-relaxed">{children}</div>
    </div>
  );
}
