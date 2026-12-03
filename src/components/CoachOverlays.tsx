// Coaching between cards: a rest countdown after each card and a short
// warm-up before hard decks. Both are skippable; the rest timer can be
// switched off and that choice is remembered on this device.
import { useEffect, useRef, useState } from "react";

const REST_KEY = "mbw_rest_timer_off";

/** Suggested rest after a card, by deck level (trainer report). */
export function restSecondsFor(difficulty: string | null | undefined): number {
  if (difficulty === "Pro") return 90;
  if (difficulty === "Advanced") return 60;
  return 45;
}

export function isRestTimerOn(): boolean {
  try {
    return localStorage.getItem(REST_KEY) !== "1";
  } catch {
    return true;
  }
}

function setRestTimerOff() {
  try {
    localStorage.setItem(REST_KEY, "1");
  } catch {
    // ignore: the timer just shows again next time
  }
}

function Sheet({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center"
      style={{ background: "oklch(0 0 0 / 0.78)" }}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div
        className="w-full max-w-[430px] rounded-t-3xl px-6 pt-6 pb-8 flex flex-col items-center gap-4"
        style={{
          background: "oklch(0.14 0.012 var(--neutral-hue))",
          border: "1px solid oklch(0.26 0.01 var(--neutral-hue) / 0.6)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function RestOverlay({
  seconds,
  onDone,
}: {
  seconds: number;
  onDone: () => void;
}) {
  const [left, setLeft] = useState(seconds);
  // The session page re-renders every second; a ref keeps the countdown
  // from restarting when it passes a new onDone.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (left <= 0) {
      done.current();
      return;
    }
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <Sheet label="Rest">
      <p
        className="text-xs font-display font-bold tracking-[0.22em] uppercase"
        style={{ color: "oklch(var(--primary))" }}
      >
        Rest
      </p>
      <p
        className="font-display font-black text-6xl text-foreground tabular-nums"
        aria-live="polite"
        data-ocid="workout-session.rest_countdown"
      >
        {mm}:{ss}
      </p>
      <p className="text-sm text-muted-foreground text-center">
        Breathe, shake it out. The next card comes when the timer ends.
      </p>
      <button
        type="button"
        onClick={onDone}
        className="w-full h-12 rounded-full font-display font-bold bg-primary text-primary-foreground"
        data-ocid="workout-session.rest_skip_button"
      >
        Skip rest
      </button>
      <button
        type="button"
        onClick={() => {
          setRestTimerOff();
          onDone();
        }}
        className="text-sm text-muted-foreground underline underline-offset-4"
        data-ocid="workout-session.rest_off_button"
      >
        Turn off rest timer
      </button>
    </Sheet>
  );
}

const WARM_UP = [
  "30 s arm circles, both ways",
  "30 s wrist circles and gentle wrist stretch",
  "30 s hip circles",
  "10 slow bodyweight squats",
  "30 s ankle bounces on the spot",
  "5 inchworms",
];

/** Before Advanced and Pro decks: jumps, pistols and handstands need warm joints. */
export function needsWarmUp(difficulty: string | null | undefined): boolean {
  return difficulty === "Advanced" || difficulty === "Pro";
}

export function WarmUpOverlay({ onDone }: { onDone: () => void }) {
  return (
    <Sheet label="Warm-up">
      <p
        className="text-xs font-display font-bold tracking-[0.22em] uppercase"
        style={{ color: "oklch(var(--primary))" }}
      >
        Warm-up · 3 min
      </p>
      <ul className="w-full flex flex-col gap-2" data-ocid="workout-session.warmup_list">
        {WARM_UP.map((step) => (
          <li key={step} className="text-sm text-foreground font-body">
            • {step}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onDone}
        className="w-full h-12 rounded-full font-display font-bold bg-primary text-primary-foreground"
        data-ocid="workout-session.warmup_done_button"
      >
        I'm warm, start
      </button>
    </Sheet>
  );
}
