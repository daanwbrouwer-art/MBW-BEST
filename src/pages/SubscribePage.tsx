import { Logo } from "@/components/Logo";
import { useTier } from "@/hooks/use-tier";
import {
  openPrivacyPolicy,
  openSubscriptionTerms,
  openTermsOfUse,
} from "@/lib/legal";
import {
  type StorePrice,
  getStorePrices,
  paymentService,
} from "@/lib/payments";
import {
  computeDiscountPct,
  ensureReferralCode,
  getCurrentEmail,
  getReferralRecord,
  markFirstPaymentDiscountUsed,
} from "@/lib/referral";
import { hasEverHadTrial } from "@/lib/trial";
import {
  ANNUAL_TIER,
  MONTHLY_TIER,
  SUBSCRIPTION_TIERS,
  type SubscriptionTier,
  type SubscriptionTierId,
  formatEUR,
  monthlyEquivalentTotal,
  weeklyPrice,
} from "@/types/subscription";
import { Capacitor } from "@capacitor/core";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { RegisterPromptModal } from "@/components/RegisterPromptModal";
import { useState } from "react";
import { toast } from "sonner";

/** "Apple ID account" on iOS, "Google Play account" everywhere else (including
 * plain browser dev, which has no real store to reference anyway) — matches
 * Apple's own required auto-renewing-subscription disclosure wording
 * (Guideline 3.1.2) exactly rather than a generic "app store account" phrase. */
const storeAccountLabel =
  Capacitor.getPlatform() === "ios"
    ? "Apple ID account"
    : "Google Play account";

const TEAL = "oklch(var(--prestige))";

export default function SubscribePage() {
  const navigate = useNavigate();
  const { purchase, guestMode: isGuest } = useTier();
  // A subscription belongs to an account: it follows the user to a new
  // phone and their workouts are saved. Guests create a free account first.
  const [showAccountPrompt, setShowAccountPrompt] = useState(false);
  const [selectedTierId, setSelectedTierId] = useState<SubscriptionTierId>(
    ANNUAL_TIER.id,
  );
  const [isPurchasing, setIsPurchasing] = useState(false);

  const email = getCurrentEmail();
  const referral = email ? getReferralRecord(email) : null;
  const discountPct = computeDiscountPct(referral);

  // Store-localized prices when RevenueCat has them (Play requires the store
  // price/currency); hardcoded EUR otherwise (web dev, products not set up).
  const { data: storePrices = {} } = useQuery({
    queryKey: ["store-prices"],
    queryFn: getStorePrices,
    staleTime: 60 * 60 * 1000,
  });
  const priceOf = (tier: SubscriptionTier) =>
    storePrices[tier.id]?.price ?? formatEUR(tier.price);

  // On the store, trust what Play reports for this user (a reinstall clears
  // the local flag but not Play's record); the local flag is the web fallback.
  const trialEligible = storePrices.annual
    ? (storePrices.annual.freeTrialDays ?? 0) > 0
    : !hasEverHadTrial();
  const selectedTier = SUBSCRIPTION_TIERS.find((t) => t.id === selectedTierId)!;
  const showTrial = selectedTier.hasTrial && trialEligible;

  const handlePurchase = async () => {
    if (isGuest) {
      setShowAccountPrompt(true);
      return;
    }
    setIsPurchasing(true);
    try {
      const result = await paymentService.purchase(selectedTierId, {
        discountPct,
        startTrial: showTrial,
      });
      if (result.success) {
        purchase(selectedTierId, discountPct, showTrial);
        if (email) {
          ensureReferralCode(email);
          if (discountPct > 0) markFirstPaymentDiscountUsed(email);
        }
        toast(
          showTrial ? "Your free trial has started!" : "You're subscribed!",
          {
            description: showTrial
              ? `Full access for 7 days, then ${priceOf(selectedTier)}/year.`
              : `Welcome to MyBodyWeight ${selectedTier.label}.`,
            duration: 4500,
          },
        );
        navigate({ to: "/home" });
      } else {
        toast("Purchase failed", {
          description: result.error ?? "Please try again.",
          duration: 4000,
        });
      }
    } finally {
      setIsPurchasing(false);
    }
  };

  return (
    <div
      className="min-h-dvh bg-background flex flex-col max-w-[430px] mx-auto"
      data-ocid="subscribe.page"
    >
      <div
        className="pointer-events-none fixed inset-0 max-w-[430px] mx-auto"
        style={{
          background:
            "radial-gradient(ellipse 80% 40% at 50% 0%, oklch(var(--a22) 0.04 var(--prestige-h) / 0.22) 0%, transparent 65%)",
        }}
      />

      <header className="relative flex items-center gap-3 px-5 pt-12 pb-4">
        <button
          type="button"
          onClick={() => navigate({ to: "/home" })}
          className="w-10 h-10 rounded-xl bg-card border border-border/60 flex items-center justify-center text-muted-foreground hover:text-prestige hover:border-prestige/45 transition-smooth"
          data-ocid="subscribe.back_button"
          aria-label="Go back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <Logo size="sm" iconOnly className="opacity-70" />
      </header>

      <div className="relative flex-1 px-5 pb-10 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <h1 className="font-display font-black text-2xl text-foreground leading-tight">
            Unlock full access
          </h1>
          <p className="text-sm text-muted-foreground font-body mt-1.5 leading-relaxed">
            Unlimited cards, every deck and level as it's released,
            achievements, and your full streak history.
          </p>
        </motion.div>

        <div className="flex flex-col gap-3 mb-6">
          {SUBSCRIPTION_TIERS.map((tier, i) => (
            <PlanCard
              key={tier.id}
              tier={tier}
              index={i}
              selected={tier.id === selectedTierId}
              trialEligible={trialEligible}
              storePrice={storePrices[tier.id]}
              onSelect={() => setSelectedTierId(tier.id)}
            />
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl p-4 mb-5"
          style={{
            background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
            border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
          }}
          data-ocid="subscribe.summary"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm text-muted-foreground font-body">
              {selectedTier.label} plan
            </span>
            <span className="text-sm text-muted-foreground font-body tabular-nums">
              {priceOf(selectedTier)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground font-body">
            {selectedTier.billingPeriodLabel} · charged to your{" "}
            {storeAccountLabel}
          </p>
          {selectedTier.id === "monthly" && storePrices.monthly?.intro && (
            <p
              className="text-xs font-body mt-2 pt-2"
              style={{
                borderTop:
                  "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                color: TEAL,
              }}
              data-ocid="subscribe.summary.intro_price"
            >
              Launch offer: {storePrices.monthly.intro.price} a month for your
              first {storePrices.monthly.intro.months} months, then{" "}
              {priceOf(selectedTier)} {selectedTier.billingPeriodLabel}.
            </p>
          )}
        </motion.div>

        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={handlePurchase}
          disabled={isPurchasing}
          className="w-full h-14 rounded-full flex items-center justify-center font-display font-bold text-sm tracking-wide bg-prestige text-primary-foreground transition-smooth hover:opacity-90 active:scale-[0.98] disabled:opacity-60 mb-3"
          data-ocid="subscribe.purchase_button"
        >
          {isPurchasing ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
              Processing...
            </span>
          ) : showTrial ? (
            "Start 7-day free trial"
          ) : (
            `Subscribe, ${priceOf(selectedTier)}`
          )}
        </motion.button>

        {showTrial && (
          <p className="text-center text-xs text-muted-foreground font-body mb-3">
            Free for 7 days, then {priceOf(selectedTier)}/year. Cancel anytime.
          </p>
        )}

        <p className="text-center text-xs text-muted-foreground font-body leading-relaxed">
          Payment will be charged to your {storeAccountLabel} at confirmation of
          purchase. Subscriptions automatically renew unless auto-renew is
          turned off at least 24 hours before the end of the current period, your account will be charged for renewal within 24 hours prior to the
          end of the current period. Subscriptions may be managed by you, and
          auto-renewal may be turned off, by going to your account settings
          after purchase.
        </p>
        <p className="text-center text-xs text-muted-foreground/70 font-body mt-2">
          <button
            type="button"
            onClick={openTermsOfUse}
            className="underline hover:text-muted-foreground transition-smooth"
            data-ocid="subscribe.terms_link"
          >
            Terms of Use
          </button>
          {" · "}
          <button
            type="button"
            onClick={openSubscriptionTerms}
            className="underline hover:text-muted-foreground transition-smooth"
            data-ocid="subscribe.subscription_terms_link"
          >
            Subscription Terms
          </button>
          {" · "}
          <button
            type="button"
            onClick={openPrivacyPolicy}
            className="underline hover:text-muted-foreground transition-smooth"
            data-ocid="subscribe.privacy_link"
          >
            Privacy Policy
          </button>
        </p>
      </div>

      <AnimatePresence>
        {showAccountPrompt && (
          <RegisterPromptModal
            title="Create your free account first"
            body="Your subscription is linked to your account, so it stays with you if you change phones, and every workout is saved to your history. It takes under a minute."
            onClose={() => setShowAccountPrompt(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Plan card ──────────────────────────────────────────────────────────────

function PlanCard({
  tier,
  index,
  selected,
  trialEligible,
  storePrice,
  onSelect,
}: {
  tier: SubscriptionTier;
  index: number;
  selected: boolean;
  trialEligible: boolean;
  storePrice?: StorePrice;
  onSelect: () => void;
}) {
  const isAnnual = tier.id === ANNUAL_TIER.id;
  const isMonthly = tier.id === MONTHLY_TIER.id;
  const showTrialTag = isAnnual && trialEligible;

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05 + index * 0.06, duration: 0.35 }}
      whileTap={{ scale: 0.98 }}
      onClick={onSelect}
      className="relative w-full rounded-3xl border text-left transition-smooth overflow-hidden"
      style={{
        background: isAnnual
          ? "oklch(var(--a17) 0.03 var(--prestige-h) / 0.4)"
          : "oklch(var(--s16) 0.012 var(--neutral-hue))",
        borderColor: selected
          ? isAnnual
            ? "oklch(var(--prestige) / 0.85)"
            : "oklch(var(--prestige) / 0.5)"
          : "oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
        boxShadow: isAnnual
          ? selected
            ? "0 0 32px oklch(var(--prestige-fill) / 0.4), 0 4px 20px oklch(0 0 0 / calc(0.3 * var(--shade)))"
            : "0 0 20px oklch(var(--prestige-fill) / 0.18)"
          : selected
            ? "0 0 16px oklch(var(--prestige-fill) / 0.18)"
            : "none",
      }}
      data-ocid={`subscribe.plan_card.${tier.id}`}
    >
      {isAnnual && (
        <div
          className="px-4 py-1.5 flex items-center justify-between"
          style={{ background: "oklch(var(--prestige-fill) / 0.18)" }}
        >
          <span
            className="text-xs font-display font-black uppercase tracking-widest"
            style={{ color: TEAL }}
          >
            ⭐ Best Value
          </span>
          <span
            className="text-xs font-display font-black uppercase tracking-widest px-2 py-0.5 rounded-full"
            style={{
              background: "oklch(var(--prestige-fill))",
              color: "oklch(var(--t10) 0.01 var(--neutral-hue))",
            }}
          >
            Save {tier.savingsVsMonthlyPct}%
          </span>
        </div>
      )}

      <div className="p-4 flex items-center gap-3">
        {/* Selection indicator */}
        <div
          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
          style={{
            background: selected ? "oklch(var(--prestige-fill))" : "transparent",
            border: selected
              ? "none"
              : "1.5px solid oklch(var(--b40) 0.01 var(--neutral-hue))",
          }}
        >
          {selected && (
            <Check
              className="w-3 h-3"
              style={{ color: "oklch(var(--t08) 0.005 var(--neutral-hue))" }}
              strokeWidth={3}
            />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <h3 className="font-display font-black text-base text-ink">
              {tier.label}
            </h3>
            {!isAnnual && tier.savingsVsMonthlyPct > 0 && (
              <span
                className="text-xs font-display font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full"
                style={{
                  background: "oklch(var(--prestige-fill) / 0.15)",
                  color: TEAL,
                }}
              >
                Save {tier.savingsVsMonthlyPct}%
              </span>
            )}
            {showTrialTag && (
              <span
                className="text-xs font-display font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full"
                style={{
                  background: "oklch(var(--prestige-fill) / 0.18)",
                  color: "oklch(var(--prestige))",
                }}
              >
                7-day trial
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2 flex-wrap">
            {isAnnual && !storePrice && (
              <span className="text-xs text-muted-foreground/60 font-body line-through">
                {formatEUR(monthlyEquivalentTotal(tier))}
              </span>
            )}
            <span className="font-display font-black text-lg text-ink">
              {storePrice?.price ?? formatEUR(tier.price)}
            </span>
            <span className="text-xs text-muted-foreground font-body">
              {tier.billingPeriodLabel}
            </span>
          </div>

          {/* Intro offers (launch offer: 20% off 3 months) exist only on Monthly. */}
          {isMonthly && storePrice?.intro && (
            <p
              className="text-xs font-body mt-0.5"
              style={{ color: TEAL }}
              data-ocid="subscribe.intro_price"
            >
              {storePrice.intro.price} a month for your first{" "}
              {storePrice.intro.months}{" "}
              {storePrice.intro.months === 1 ? "month" : "months"}, then{" "}
              {storePrice.price} {tier.billingPeriodLabel}
            </p>
          )}
          {!isMonthly && (
            <p className="text-xs text-muted-foreground/80 font-body mt-0.5">
              ≈ {storePrice?.perMonth ?? formatEUR(tier.perMonthEquivalent)}
              /month
              {isAnnual &&
                ` · just ${storePrice?.perWeek ?? formatEUR(weeklyPrice(tier))}/week`}
            </p>
          )}
        </div>
      </div>
    </motion.button>
  );
}
