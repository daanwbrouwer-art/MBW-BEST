import { useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";

const VALUE_PROPS: { emoji: string; text: string }[] = [
  { emoji: "🃏", text: "Unlimited card draws, no weekly limits" },
  { emoji: "🏆", text: "Achievements and streaks" },
  { emoji: "⭐", text: "Access to all Pro decks" },
];

/**
 * The shared full-screen paywall — shown whenever a user hits their weekly
 * card limit or taps a subscriber-only feature. `onSubscribe` is a thin
 * wrapper the caller wires up (today: navigates to /subscribe, the app's
 * real checkout flow — the actual payment provider integration lives
 * there, behind `src/lib/payments.ts`).
 */
export function PaywallModal({
  onDismiss,
  guest = false,
}: {
  onDismiss: () => void;
  /** A guest can still get more cards for free by signing up: offer that first. */
  guest?: boolean;
}) {
  const navigate = useNavigate();

  const handleSignUp = () => {
    onDismiss();
    navigate({ to: "/onboarding/create-account" });
  };

  const handleSubscribe = () => {
    onDismiss();
    navigate({ to: "/subscribe" });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex items-center justify-center px-5"
      style={{ background: "oklch(0.05 0.005 var(--neutral-hue) / 0.92)" }}
      data-ocid="paywall.modal"
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.96 }}
        transition={{ ease: [0.16, 1, 0.3, 1], duration: 0.4 }}
        className="w-full max-w-[400px] rounded-3xl overflow-hidden"
        style={{
          background: "oklch(var(--background))",
          border: "1px solid oklch(var(--prestige) / 0.3)",
          boxShadow: "0 20px 60px oklch(0 0 0 / calc(0.6 * var(--shade)))",
        }}
      >
        <div className="px-6 pt-8 pb-7">
          <h2 className="font-display font-black text-2xl text-ink text-center leading-tight mb-2">
            {guest ? "You used your 10 free cards" : "Unlock your full potential 💪"}
          </h2>
          <p className="text-sm text-ink/70 font-body text-center mb-6">
            {guest
              ? "Sign up free for 20 cards a week, or subscribe for unlimited workouts and all decks."
              : "Get unlimited workouts, all decks, achievements, and more."}
          </p>

          <div className="flex flex-col gap-3 mb-7">
            {VALUE_PROPS.map((prop) => (
              <div
                key={prop.text}
                className="flex items-center gap-3 rounded-2xl px-4 py-3"
                style={{
                  background: "oklch(var(--a17) 0.015 var(--prestige-h) / 0.25)",
                  border: "1px solid oklch(var(--prestige) / 0.2)",
                }}
              >
                <span className="text-xl shrink-0" aria-hidden="true">
                  {prop.emoji}
                </span>
                <p className="text-sm text-ink/90 font-body leading-snug">
                  {prop.text}
                </p>
              </div>
            ))}
          </div>

          {guest && (
            <button
              type="button"
              onClick={handleSignUp}
              className="w-full h-14 rounded-full flex items-center justify-center font-display font-bold text-base tracking-wide bg-prestige text-primary-foreground transition-smooth hover:opacity-90 active:scale-[0.98] mb-3"
              data-ocid="paywall.signup_button"
            >
              Sign up free for 20 cards
            </button>
          )}
          <button
            type="button"
            onClick={handleSubscribe}
            className={
              guest
                ? "w-full h-12 rounded-full flex items-center justify-center font-display font-bold text-sm tracking-wide border border-prestige/40 text-ink transition-smooth hover:opacity-90 active:scale-[0.98] mb-3"
                : "w-full h-14 rounded-full flex items-center justify-center font-display font-bold text-base tracking-wide bg-prestige text-primary-foreground transition-smooth hover:opacity-90 active:scale-[0.98] mb-3"
            }
            data-ocid="paywall.subscribe_button"
          >
            Subscribe now
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="w-full h-11 text-center text-sm text-muted-foreground hover:text-foreground transition-smooth"
            data-ocid="paywall.dismiss_link"
          >
            Not now
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
