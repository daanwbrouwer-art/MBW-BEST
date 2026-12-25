// Coaching before a workout: a short, skippable warm-up before hard decks.
// No rest timer between cards: cards have no time limit, people rest as they like.
import { useEffect, useRef, useState } from "react";

function Sheet({
  children,
  label,
}: { children: React.ReactNode; label: string }) {
  return (
    <div
      className="fixed inset-0 z-[60] backdrop-blur-[3px] flex items-end justify-center"
      style={{ background: "oklch(0 0 0 / 0.78)" }}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div
        className="w-full max-w-[430px] rounded-t-3xl px-6 pt-6 pb-8 flex flex-col items-center gap-4"
        style={{
          background: "oklch(var(--s14) 0.012 var(--neutral-hue))",
          border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.6)",
        }}
      >
        {children}
      </div>
    </div>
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
      <ul
        className="w-full flex flex-col gap-2"
        data-ocid="workout-session.warmup_list"
      >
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
