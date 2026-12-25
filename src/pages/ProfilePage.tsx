import { ConfirmIcon, useConfirmed } from "@/components/ConfirmIcon";
import { Logo } from "@/components/Logo";
import { WeeklyGoalPicker } from "@/components/WeeklyGoalPicker";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useEquipmentTier } from "@/hooks/use-equipment-tier";
import { useInternetIdentity } from "@/hooks/use-local-identity";
import {
  type NotificationSettings,
  useNotifications,
} from "@/hooks/use-notifications";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useProfile } from "@/hooks/use-profile";
import { useStreak } from "@/hooks/use-streak";
import { useTier } from "@/hooks/use-tier";
import { isLocalNotificationCapable } from "@/lib/localNotifications";
import { useTrainingTotals } from "@/hooks/use-training-totals";
import { useWorkoutHistory } from "@/hooks/use-workout-history";
import {
  DEFAULT_AGE,
  DEFAULT_HEIGHT_CM,
  DEFAULT_WEIGHT_KG,
  calculateBMI,
  getBMICategory,
} from "@/lib/calories";
import { readChallengeHistory } from "@/lib/challenge";
import { signOut } from "@/lib/accountSession";
import {
  REGISTERED_WEEKLY_CARD_LIMIT,
  weeklyCardLimitFor,
} from "@/lib/cardLimit";
import { deleteAccount } from "@/lib/deleteAccount";
import {
  openManageSubscriptions,
  openPrivacyPolicy,
  openSubscriptionTerms,
  openTermsOfUse,
} from "@/lib/legal";
import { paymentService } from "@/lib/payments";
import {
  computeDiscountPct,
  ensureReferralCode,
  getCurrentEmail,
  getReferralRecord,
} from "@/lib/referral";
import {
  type MessagingPreference,
  getMarketingEmailsOptOut,
  getMessagingPreference,
  setDiscoverable,
  setMarketingEmailsOptOut,
  setMessagingPreference,
} from "@/lib/remoteBackend";
import { useWorkoutStore } from "@/store/workout";
import { CHALLENGE_TYPE_EMOJI } from "@/types/challenge";
import type { EquipmentTier } from "@/types/equipment";
import { getTier as getSubscriptionTier } from "@/types/subscription";
import type { EquipmentProfile } from "@/types/user";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Clock,
  Copy,
  Dumbbell,
  FileText,
  Flame,
  Gift,
  HelpCircle,
  Lock,
  LogOut,
  MessageCircle,
  Palette,
  Mail,
  Moon,
  RotateCcw,
  Scale,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Trophy,
  User,
  Users,
} from "lucide-react";
import { cn, formatHeld } from "@/lib/utils";
import { applyMode, getStoredMode } from "@/theme/mode";
import { SessionCalendar } from "@/components/SessionCalendar";
import { buildPastSessions } from "@/lib/pastSessions";
import { readSessions } from "@/lib/achievementSessionLog";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/** Anchor id the FAQ page's "reinstalled the app" answer scrolls to — a
 * plain hash + scrollIntoView rather than router search-param plumbing,
 * since this is the only cross-page deep link this app needs today. */
export const RESTORE_PURCHASES_ANCHOR_ID = "profile-restore-purchases";

const EQUIPMENT_ITEMS: {
  key: keyof EquipmentProfile;
  label: string;
  description: string;
}[] = [
  {
    key: "weightVest",
    label: "Weight Vest",
    description: "Adds resistance to push-ups, pull-ups, dips & squats",
  },
  {
    key: "resistanceBandLong",
    label: "Long Resistance Band",
    description: "For assisted pull-ups, stretching & warm-up",
  },
  {
    key: "resistanceBandShort",
    label: "Short Resistance Band",
    description: "For lateral walks, glute activation & rehab",
  },
  {
    key: "rings",
    label: "Rings",
    description: "For ring dips, ring rows, ring push-ups & muscle-ups",
  },
];

// Equipment tier drives the easier/harder suggestion chips shown on every
// workout card (src/components/EquipmentSuggestionChips.tsx) — separate
// from the granular per-item toggles below (EQUIPMENT_ITEMS), which drive
// card auto-substitution instead.
const EQUIPMENT_TIER_OPTIONS: {
  value: EquipmentTier;
  label: string;
  subtitle: string;
}[] = [
  { value: "bodyweight", label: "Bodyweight", subtitle: "No equipment" },
  { value: "basic", label: "Basic", subtitle: "Parallel bars + elastics" },
  { value: "advanced", label: "Advanced", subtitle: "+ Vest + rings" },
];

// Same labels and slider bounds as the onboarding body-metrics step
// (OnboardingPage.tsx's BodyMetricsStep) — kept in sync manually since
// neither is currently exported from a shared module. Editing here writes
// through the same saveOnboarding() path onboarding uses (see
// handleChangeWeight/Height/Age below), so everything downstream that reads
// via useOnboarding() — the calorie estimate on WorkoutSetupPage, the BMI
// readout here — stays consistent automatically.
const BMI_CATEGORY_LABELS: Record<string, string> = {
  underweight: "Underweight range",
  normal: "Healthy weight range",
  overweight: "Overweight range",
  obese: "Higher weight range",
};

const BODY_METRICS_BOUNDS = {
  weightKg: { min: 30, max: 180 },
  heightCm: { min: 130, max: 220 },
  age: { min: 16, max: 90 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const NOTIFICATION_ITEMS: {
  key: keyof Omit<NotificationSettings, "enabled">;
  label: string;
  description: string;
}[] = [
  {
    key: "reminders",
    label: "Training reminders",
    description: "Get reminded to train on your scheduled days",
  },
  {
    key: "weeklySummary",
    label: "Weekly summary",
    description: "Receive your weekly stats every Sunday",
  },
];

export default function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const guestMode = useWorkoutStore((s) => s.guestMode);
  const { loginStatus, clear } = useInternetIdentity();
  const isLoggedIn = loginStatus === "success";

  const { data: profile } = useProfile();
  const { data: messagingPreference } = useQuery({
    queryKey: ["messaging-preference"],
    queryFn: getMessagingPreference,
    enabled: isLoggedIn,
  });
  const { data: marketingEmailsOptOut } = useQuery({
    queryKey: ["marketing-emails-opt-out"],
    queryFn: getMarketingEmailsOptOut,
    enabled: isLoggedIn,
  });
  const { data: history } = useWorkoutHistory();
  const pastSessions = buildPastSessions(
    history,
    readSessions(guestMode && localStorage.getItem("mbw_user") === null),
    guestMode && localStorage.getItem("mbw_user") === null,
  );
  const { equipment, saveOnboarding, weightKg, age, heightCm } =
    useOnboarding();
  const currentWeightKg = weightKg ?? DEFAULT_WEIGHT_KG;
  const currentAge = age ?? DEFAULT_AGE;
  const currentHeightCm = heightCm ?? DEFAULT_HEIGHT_CM;
  const bodyMetricsBmi = calculateBMI(currentWeightKg, currentHeightCm);
  const { tier: equipmentTier, setTier: setEquipmentTier } = useEquipmentTier();
  const {
    settings: notificationSettings,
    isBlocked: notificationsBlocked,
    toggle: toggleNotification,
  } = useNotifications();
  const { streak, setWeeklyGoal } = useStreak();
  const {
    subscription,
    effectiveTier,
    isLoading: tierLoading,
    refreshSubscription,
  } = useTier();
  const [themeMode, setThemeMode] = useState(getStoredMode);
  const [isRestoring, setIsRestoring] = useState(false);

  // Deep link from the FAQ page's "reinstalled the app" answer — scrolls
  // straight to the Restore Purchases button instead of leaving the user to
  // hunt for it themselves after following a link that promised to take
  // them right to it.
  useEffect(() => {
    if (window.location.hash !== `#${RESTORE_PURCHASES_ANCHOR_ID}`) return;
    document
      .getElementById(RESTORE_PURCHASES_ANCHOR_ID)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);
  const challengeHistory =
    effectiveTier === "subscriber" ? readChallengeHistory() : [];
  const email = getCurrentEmail();
  const referralCode = email ? ensureReferralCode(email) : null;
  const referralRecord = email ? getReferralRecord(email) : null;
  const referralDiscountPct = computeDiscountPct(referralRecord);

  const [referralCopied, confirmReferralCopied] = useConfirmed();
  const handleCopyReferralCode = async () => {
    if (!referralCode) return;
    const message = `Join me on MyBodyWeight and get 10% off your first payment! Use my code ${referralCode} when you sign up.`;
    try {
      await navigator.clipboard.writeText(message);
      confirmReferralCopied();
      toast("Copied!", {
        description: "Your referral message is ready to share.",
        duration: 3000,
      });
    } catch {
      toast("Your referral code", {
        description: referralCode,
        duration: 4000,
      });
    }
  };

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      // Uploads unsynced changes, ends the server session and logs
      // RevenueCat out (lib/accountSession.ts).
      await signOut();
    } finally {
      clear();
      queryClient.clear();
      setIsLoggingOut(false);
      navigate({ to: "/onboarding/welcome", replace: true });
    }
  };

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    const result = await deleteAccount();
    setIsDeleting(false);
    if (!result.ok) {
      toast("Account not deleted", {
        description: result.error,
        duration: 6000,
      });
      return;
    }
    setIsDeleteDialogOpen(false);
    clear();
    queryClient.clear();
    toast("Account deleted", {
      description: "Your account and data have been permanently removed.",
      duration: 5000,
    });
    navigate({ to: "/onboarding/welcome" });
  };

  const handleToggleEquipment = (key: keyof EquipmentProfile) => {
    saveOnboarding({ equipment: { ...equipment, [key]: !equipment[key] } });
  };

  const handleChangeWeight = (value: number) => {
    const { min, max } = BODY_METRICS_BOUNDS.weightKg;
    saveOnboarding({ weightKg: clamp(value, min, max) });
  };

  const handleChangeHeight = (value: number) => {
    const { min, max } = BODY_METRICS_BOUNDS.heightCm;
    saveOnboarding({ heightCm: clamp(value, min, max) });
  };

  const handleChangeAge = (value: number) => {
    const { min, max } = BODY_METRICS_BOUNDS.age;
    saveOnboarding({ age: clamp(value, min, max) });
  };

  // Onboarding stays complete during a retake: OnboardingPage sees
  // ?retake=1, prefills the old answers, and Back or Finish return here.
  const handleRetakeAssessment = () => {
    // Replace: Finish replaces the questionnaire with Profile again, so
    // history doesn't end up with Profile twice.
    navigate({ to: "/onboarding", search: { retake: "1" }, replace: true });
  };

  const handleRestorePurchases = async () => {
    setIsRestoring(true);
    try {
      const result = await paymentService.restorePurchases();
      if (result.success) {
        const hasPremium = await refreshSubscription();
        toast(hasPremium ? "Premium restored" : "Nothing to restore", {
          description: hasPremium
            ? "Your subscription is active on this account."
            : "We couldn't find an active subscription for this store account.",
        });
      } else {
        toast("Restore failed", {
          description: result.error ?? "Please try again.",
        });
      }
    } finally {
      setIsRestoring(false);
    }
  };

  // Shows the new setting at once, then saves it; puts the old one back if
  // the server refuses. One save at a time, so quick taps can't land out of order.
  const isSavingSetting = useRef(false);
  const saveNow = async (
    queryKey: unknown[],
    value: unknown,
    save: () => Promise<{ ok: true } | { ok: false; error: string }>,
    failed: string,
  ) => {
    if (isSavingSetting.current) return;
    isSavingSetting.current = true;
    try {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, value);
      const result = await save().catch((err: Error) => ({
        ok: false as const,
        error: err.message,
      }));
      if (!result.ok) {
        queryClient.setQueryData(queryKey, before);
        toast(failed, { description: result.error });
      }
      queryClient.invalidateQueries({ queryKey });
    } finally {
      isSavingSetting.current = false;
    }
  };

  const handleToggleDiscoverable = (discoverable: boolean) =>
    saveNow(
      ["profile", guestMode],
      profile && { ...profile, discoverable },
      () => setDiscoverable(discoverable),
      "Couldn't update visibility",
    );

  const handleSetMessagingPreference = (preference: MessagingPreference) =>
    saveNow(
      ["messaging-preference"],
      preference,
      () => setMessagingPreference(preference),
      "Couldn't update messaging preference",
    );

  const handleToggleMarketingEmails = (receiveEmails: boolean) =>
    saveNow(
      ["marketing-emails-opt-out"],
      !receiveEmails,
      () => setMarketingEmailsOptOut(!receiveEmails),
      "Couldn't update email preference",
    );

  // Same totals as Home (saved history + workouts logged on this phone).
  const {
    workouts: totalWorkouts,
    calories: totalCalories,
    reps: totalReps,
    holdSeconds: totalHoldSeconds,
  } = useTrainingTotals();

  return (
    <div
      className="min-h-dvh bg-background flex flex-col max-w-[430px] mx-auto pb-28"
      data-ocid="profile.page"
    >
      {/* Radial gradient */}
      <div
        className="absolute inset-0 pointer-events-none max-w-[430px] mx-auto"
        style={{
          background:
            "radial-gradient(ellipse 80% 40% at 50% 0%, oklch(var(--a22) 0.04 var(--primary-h) / 0.22) 0%, transparent 60%)",
        }}
      />

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-5 pt-12 pb-4">
        <button
          type="button"
          className="w-9 h-9 rounded-xl bg-card/80 border border-border/60 flex items-center justify-center text-muted-foreground hover:border-primary/50 hover:text-primary transition-smooth"
          onClick={() => navigate({ to: "/home" })}
          data-ocid="profile.back_button"
          aria-label="Go back to home"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <Logo size="sm" showIcon />
        {isLoggedIn ? (
          <button
            type="button"
            className="w-9 h-9 rounded-xl bg-card/80 border border-border/60 flex items-center justify-center text-muted-foreground hover:border-destructive/50 hover:text-destructive transition-smooth"
            onClick={() => setIsLogoutDialogOpen(true)}
            disabled={isLoggingOut}
            data-ocid="profile.logout_button"
            aria-label="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        ) : (
          <div className="w-9" />
        )}
      </header>

      <div className="relative z-10 flex flex-col flex-1 px-5 pb-10">
        {/* Avatar + name */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center pt-4 pb-8"
        >
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center mb-4"
            style={{
              background: "oklch(var(--a17) 0.015 var(--primary-h) / 0.3)",
              border: "2px solid oklch(var(--primary) / 0.4)",
              boxShadow: "0 0 40px oklch(var(--primary-fill) / 0.18)",
            }}
          >
            <User
              className="w-9 h-9"
              style={{ color: "oklch(var(--primary))" }}
            />
          </div>
          <h1 className="font-display font-black text-2xl text-foreground mb-1">
            {profile?.username ?? (isLoggedIn ? "Athlete" : "Guest")}
          </h1>
          <span
            className="text-xs font-display font-bold px-3 py-1 rounded-full"
            style={{
              background: isLoggedIn
                ? "oklch(var(--primary-fill) / 0.12)"
                : "oklch(var(--s28) 0.01 var(--neutral-hue) / 0.6)",
              color: isLoggedIn
                ? "oklch(var(--primary))"
                : "oklch(var(--t62) 0.008 var(--neutral-hue))",
              border: isLoggedIn
                ? "1px solid oklch(var(--primary) / 0.25)"
                : "1px solid oklch(var(--b32) 0.01 var(--neutral-hue) / 0.5)",
            }}
          >
            {isLoggedIn ? "REGISTERED" : "GUEST MODE"}
          </span>
        </motion.div>

        {/* Stats */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.45 }}
          className="grid grid-cols-2 gap-3 mb-6"
        >
          {[
            {
              icon: <Dumbbell className="w-4 h-4" />,
              label: "Workouts",
              value: totalWorkouts.toString(),
            },
            {
              icon: <Flame className="w-4 h-4" />,
              label: "Calories",
              value: totalCalories.toString(),
            },
            {
              icon: <Clock className="w-4 h-4" />,
              label: "Total Reps",
              value: totalReps.toString(),
            },
            {
              icon: <Timer className="w-4 h-4" />,
              label: "Time Held",
              value: formatHeld(totalHoldSeconds),
            },
          ].map((stat, i) => (
            <div
              key={stat.label}
              className="rounded-2xl p-3.5 flex flex-col items-center gap-1.5 text-center"
              style={{
                background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.6)",
              }}
              data-ocid={`profile.stat.item.${i + 1}`}
            >
              <span style={{ color: "oklch(var(--primary))" }}>
                {stat.icon}
              </span>
              <p className="font-display font-black text-xl text-foreground leading-none">
                {stat.value}
              </p>
              <p className="text-xs font-body text-muted-foreground uppercase tracking-wider">
                {stat.label}
              </p>
            </div>
          ))}
          <button
            type="button"
            onClick={() => navigate({ to: "/recap" })}
            className="col-span-2 rounded-2xl px-4 py-3 flex items-center justify-between text-sm font-display font-bold text-foreground transition-smooth active:scale-[0.99]"
            style={{
              background: "oklch(var(--primary-fill) / 0.1)",
              border: "1px solid oklch(var(--primary) / 0.3)",
            }}
            data-ocid="profile.recaps_button"
          >
            <span>📅 Monthly & yearly recaps</span>
            <span aria-hidden="true">→</span>
          </button>
        </motion.div>

        {/* Equipment Tier — segmented control driving the workout-card
            suggestion chips. Distinct from "My Equipment" below, which
            drives card auto-substitution instead. */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.equipment_tier_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <Dumbbell className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Equipment Tier
            </p>
          </div>
          <p className="text-xs text-muted-foreground font-body mb-3 leading-snug">
            Shows easier/harder variant suggestions on your workout cards using
            equipment you own. Your exercise and rep count never change.
          </p>
          <div
            className="grid grid-cols-3 gap-2"
            data-ocid="profile.equipment_tier.segmented_control"
          >
            {EQUIPMENT_TIER_OPTIONS.map((option) => {
              const selected = equipmentTier === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setEquipmentTier(option.value)}
                  className="rounded-2xl px-2 py-3 flex flex-col items-center text-center gap-0.5 transition-smooth"
                  style={
                    selected
                      ? {
                          background: "oklch(var(--primary-fill) / 0.14)",
                          border: "1px solid oklch(var(--primary) / 0.6)",
                          boxShadow: "0 0 16px oklch(var(--primary-fill) / 0.18)",
                        }
                      : {
                          background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                          border:
                            "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.6)",
                        }
                  }
                  data-ocid={`profile.equipment_tier.option_${option.value}`}
                >
                  <span
                    className="font-display font-bold text-xs"
                    style={{
                      color: selected
                        ? "oklch(var(--primary))"
                        : "oklch(var(--t92) 0.01 var(--neutral-hue))",
                    }}
                  >
                    {option.label}
                  </span>
                  <span className="text-xs font-body leading-tight text-muted-foreground">
                    {option.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* My Equipment */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.17, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.equipment_section"
        >
          <div className="flex items-center justify-between mb-3">
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              My Equipment
            </p>
            <button
              type="button"
              onClick={handleRetakeAssessment}
              className="flex items-center gap-1 text-xs font-display font-bold uppercase tracking-wide text-primary hover:opacity-75 transition-smooth"
              data-ocid="profile.retake_assessment_button"
            >
              <RotateCcw className="w-3 h-3" /> Retake Assessment
            </button>
          </div>
          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
          >
            {EQUIPMENT_ITEMS.map((item, i) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
                style={{
                  borderBottom:
                    i < EQUIPMENT_ITEMS.length - 1
                      ? "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)"
                      : "none",
                }}
                data-ocid={`profile.equipment.item.${i + 1}`}
              >
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm text-foreground">
                    {item.label}
                  </p>
                  <p className="text-xs text-muted-foreground font-body mt-0.5 leading-snug">
                    {item.description}
                  </p>
                </div>
                <Switch
                  checked={equipment[item.key]}
                  aria-label={item.label}
                  onCheckedChange={() => handleToggleEquipment(item.key)}
                  data-ocid={`profile.equipment.toggle.${i + 1}`}
                />
              </div>
            ))}
          </div>
        </motion.div>

        {/* Body Metrics — feeds the calorie/BMI estimate on Workout Setup
            and the post-workout summary (src/lib/calories.ts). Same Slider
            component, bounds, and BMI labels as onboarding's body-metrics
            step, writing through the same saveOnboarding() path so nothing
            downstream needs to change to pick up an edit here. */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.175, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.body_metrics_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <Scale className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Body Metrics
            </p>
          </div>
          <div
            className="rounded-2xl p-4 flex flex-col gap-6"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            data-ocid="profile.body_metrics_card"
          >
            <p className="text-xs text-muted-foreground font-body leading-snug">
              Keeps your calorie estimate accurate as your weight or height
              changes.
            </p>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-body text-muted-foreground">
                  Weight
                </span>
                <span className="font-display font-bold text-sm text-primary tabular-nums">
                  {currentWeightKg} kg
                </span>
              </div>
              <Slider
                value={[currentWeightKg]}
                onValueChange={([v]) => handleChangeWeight(v)}
                min={BODY_METRICS_BOUNDS.weightKg.min}
                max={BODY_METRICS_BOUNDS.weightKg.max}
                step={1}
                data-ocid="profile.body_metrics.weight_slider"
                aria-label="Weight in kilograms"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-body text-muted-foreground">
                  Height
                </span>
                <span className="font-display font-bold text-sm text-primary tabular-nums">
                  {currentHeightCm} cm
                </span>
              </div>
              <Slider
                value={[currentHeightCm]}
                onValueChange={([v]) => handleChangeHeight(v)}
                min={BODY_METRICS_BOUNDS.heightCm.min}
                max={BODY_METRICS_BOUNDS.heightCm.max}
                step={1}
                data-ocid="profile.body_metrics.height_slider"
                aria-label="Height in centimetres"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-body text-muted-foreground">
                  Age
                </span>
                <span className="font-display font-bold text-sm text-primary tabular-nums">
                  {currentAge} years old
                </span>
              </div>
              <Slider
                value={[currentAge]}
                onValueChange={([v]) => handleChangeAge(v)}
                min={BODY_METRICS_BOUNDS.age.min}
                max={BODY_METRICS_BOUNDS.age.max}
                step={1}
                data-ocid="profile.body_metrics.age_slider"
                aria-label="Age in years"
              />
            </div>
            <div
              className="rounded-xl px-4 py-3 flex items-center justify-between"
              style={{
                background: "oklch(var(--a17) 0.04 var(--primary-h) / 0.35)",
                border: "1px solid oklch(var(--primary) / 0.25)",
              }}
              data-ocid="profile.body_metrics.bmi_readout"
            >
              <div>
                <p className="text-xs text-muted-foreground">Your BMI</p>
                <p className="text-sm font-bold text-foreground">
                  {BMI_CATEGORY_LABELS[getBMICategory(bodyMetricsBmi)]}
                </p>
              </div>
              <p className="text-2xl font-display font-black text-primary tabular-nums">
                {bodyMetricsBmi.toFixed(1)}
              </p>
            </div>
          </div>
        </motion.div>

        {/* Notifications */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.notifications_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <Bell className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Notifications
            </p>
          </div>
          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
          >
            {NOTIFICATION_ITEMS.map((item, i) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
                style={{
                  borderBottom:
                    i < NOTIFICATION_ITEMS.length - 1
                      ? "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)"
                      : "none",
                }}
                data-ocid={`profile.notifications.item.${i + 1}`}
              >
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm text-foreground">
                    {item.label}
                  </p>
                  <p className="text-xs text-muted-foreground font-body mt-0.5 leading-snug">
                    {item.description}
                  </p>
                </div>
                <Switch
                  checked={notificationSettings[item.key]}
                  aria-label={item.label}
                  onCheckedChange={() => toggleNotification(item.key)}
                  data-ocid={`profile.notifications.toggle.${i + 1}`}
                />
              </div>
            ))}
          </div>
          {notificationsBlocked && (
            <p className="text-xs text-muted-foreground font-body mt-2 px-1 leading-relaxed">
              {isLocalNotificationCapable()
                ? "Notifications are blocked for this app. Enable them in your device's system settings to use reminders."
                : "Notifications are blocked in your browser for this site. Enable them in your browser's site settings to use reminders."}
            </p>
          )}
        </motion.div>

        {/* Nearby athletes visibility */}
        {isLoggedIn && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.205, duration: 0.45 }}
            className="mb-6"
            data-ocid="profile.discoverable_section"
          >
            <div className="flex items-center gap-1.5 mb-3">
              <Users className="w-3 h-3 text-muted-foreground" />
              <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
                Nearby Athletes
              </p>
            </div>
            <div
              className="rounded-2xl overflow-hidden"
              style={{
                background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
              }}
            >
              <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm text-foreground">
                    Visible to nearby athletes
                  </p>
                  <p className="text-xs text-muted-foreground font-body mt-0.5 leading-snug">
                    Lets other users find you in the Nearby list. Off by default, shares only a rounded (about 1 km) location and your
                    last-active time, never your exact position.
                  </p>
                </div>
                <Switch
                  checked={profile?.discoverable ?? false}
                  aria-label="Visible to nearby athletes"
                  onCheckedChange={handleToggleDiscoverable}
                  data-ocid="profile.discoverable_toggle"
                />
              </div>
              <button
                type="button"
                onClick={() => navigate({ to: "/nearby" })}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
                style={{
                  borderTop:
                    "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)",
                }}
                data-ocid="profile.view_nearby_button"
              >
                <span className="font-display font-bold text-sm text-foreground">
                  View nearby athletes
                </span>
                <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
              </button>
            </div>
          </motion.div>
        )}

        {/* Messaging */}
        {isLoggedIn && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.208, duration: 0.45 }}
            className="mb-6"
            data-ocid="profile.messaging_section"
          >
            <div className="flex items-center gap-1.5 mb-3">
              <MessageCircle className="w-3 h-3 text-muted-foreground" />
              <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
                Messaging
              </p>
            </div>
            <div
              className="rounded-2xl overflow-hidden"
              style={{
                background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
              }}
            >
              <div className="px-5 py-3.5">
                <p className="font-display font-bold text-sm text-foreground mb-0.5">
                  Who can message you
                </p>
                <p className="text-xs text-muted-foreground font-body mb-3 leading-snug">
                  Controls who can start a chat with you from Nearby Athletes.
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { value: "same_gender_only", label: "Same gender" },
                      { value: "anyone", label: "Anyone" },
                      { value: "no_one", label: "No one" },
                    ] as const
                  ).map((option) => {
                    const selected = messagingPreference === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() =>
                          handleSetMessagingPreference(option.value)
                        }
                        className="px-3.5 py-1.5 rounded-full text-xs font-display font-bold transition-smooth disabled:opacity-50"
                        style={
                          selected
                            ? {
                                background: "oklch(var(--primary-fill) / 0.18)",
                                color: "oklch(var(--primary))",
                                border: "1px solid oklch(var(--primary) / 0.5)",
                              }
                            : {
                                background:
                                  "oklch(var(--s17) 0.012 var(--neutral-hue))",
                                color: "oklch(var(--t62) 0.008 var(--neutral-hue))",
                                border:
                                  "1px solid oklch(var(--b28) 0.01 var(--neutral-hue))",
                              }
                        }
                        data-ocid={`profile.messaging_preference.${option.value}`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate({ to: "/chat" })}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
                style={{
                  borderTop:
                    "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)",
                }}
                data-ocid="profile.view_chats_button"
              >
                <span className="font-display font-bold text-sm text-foreground">
                  View messages
                </span>
                <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
              </button>
            </div>
          </motion.div>
        )}

        {/* Email preferences */}
        {isLoggedIn && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.209, duration: 0.45 }}
            className="mb-6"
            data-ocid="profile.email_section"
          >
            <div className="flex items-center gap-1.5 mb-3">
              <Mail className="w-3 h-3 text-muted-foreground" />
              <p className="font-display font-bold text-[10px] uppercase tracking-widest text-muted-foreground">
                Email
              </p>
            </div>
            <div
              className="rounded-2xl overflow-hidden flex items-center justify-between gap-3 px-5 py-3.5"
              style={{
                background: "oklch(var(--a16) 0.01 260)",
                border: "1px solid oklch(var(--b26) 0.01 260 / 0.5)",
              }}
            >
              <div className="min-w-0">
                <p className="font-display font-bold text-sm text-foreground">
                  Email updates
                </p>
                <p className="text-xs text-muted-foreground font-body mt-0.5 leading-snug">
                  News and tips from MyBodyWeight. Account and security
                  emails (like password resets) are always sent regardless.
                </p>
              </div>
              <Switch
                checked={!marketingEmailsOptOut}
                aria-label="Email updates"
                onCheckedChange={handleToggleMarketingEmails}
                data-ocid="profile.marketing_emails_toggle"
              />
            </div>
          </motion.div>
        )}

        {/* Training Goal */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.21, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.training_goal_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <Flame className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Training Goal
            </p>
          </div>
          <div
            className="rounded-2xl p-4"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
          >
            <p className="text-xs text-muted-foreground font-body mb-3 leading-snug">
              How many days a week do you want to train? This is your weekly
              streak goal.
            </p>
            <WeeklyGoalPicker
              value={streak.weeklyGoal}
              onChange={setWeeklyGoal}
            />
            <p className="text-center text-sm font-medium text-primary mt-3">
              {streak.weeklyGoal} {streak.weeklyGoal === 1 ? "day" : "days"} a
              week
            </p>
          </div>
        </motion.div>

        {/* Weekly Challenges */}
        {effectiveTier !== "guest" && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.215, duration: 0.45 }}
            className="mb-6"
            data-ocid="profile.challenges_section"
          >
            <div className="flex items-center gap-1.5 mb-3">
              <Trophy className="w-3 h-3 text-muted-foreground" />
              <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
                Weekly Challenges
              </p>
            </div>
            {tierLoading ? (
              <div
                className="rounded-2xl px-5 py-4 flex items-center gap-3 animate-pulse"
                style={{
                  background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                }}
                data-ocid="profile.challenges.loading"
              >
                <div
                  className="w-4 h-4 rounded-full shrink-0"
                  style={{ background: "oklch(var(--s26) 0.01 var(--neutral-hue))" }}
                />
                <div
                  className="h-3.5 w-40 rounded-full"
                  style={{ background: "oklch(var(--s24) 0.01 var(--neutral-hue))" }}
                />
              </div>
            ) : effectiveTier === "subscriber" ? (
              <div
                className="rounded-2xl overflow-hidden"
                style={{
                  background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                }}
              >
                <div
                  className="flex items-center justify-between px-5 py-4"
                  style={{
                    borderBottom:
                      challengeHistory.length > 0
                        ? "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)"
                        : "none",
                  }}
                  data-ocid="profile.challenges.won_counter"
                >
                  <span className="font-display font-bold text-sm text-foreground">
                    Challenges won
                  </span>
                  <span
                    className="font-display font-black text-sm text-right"
                    style={{ color: "oklch(var(--primary))" }}
                  >
                    {challengeHistory.length} weekly{" "}
                    {challengeHistory.length === 1 ? "challenge" : "challenges"}{" "}
                    completed
                  </span>
                </div>
                {challengeHistory.length === 0 ? (
                  <div className="px-5 py-6 text-center">
                    <p className="text-xs text-muted-foreground font-body">
                      Complete your first weekly challenge to start your log.
                    </p>
                  </div>
                ) : (
                  [...challengeHistory]
                    .reverse()
                    .slice(0, 10)
                    .map((entry, i, arr) => (
                      <div
                        key={`${entry.weekStart}-${entry.type}`}
                        className="flex items-center gap-3 px-5 py-3.5"
                        style={{
                          borderBottom:
                            i < arr.length - 1
                              ? "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)"
                              : "none",
                        }}
                        data-ocid={`profile.challenges.history.item.${i + 1}`}
                      >
                        <span className="text-lg w-6 text-center shrink-0">
                          {CHALLENGE_TYPE_EMOJI[entry.type]}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-display font-bold text-sm text-foreground truncate">
                            {entry.description}
                          </p>
                          <p className="text-xs text-muted-foreground font-body">
                            {new Date(entry.completedAt).toLocaleDateString(
                              "en-US",
                              {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              },
                            )}
                          </p>
                        </div>
                      </div>
                    ))
                )}
              </div>
            ) : (
              <div
                className="rounded-2xl px-5 py-4 flex items-center gap-3"
                style={{
                  background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
                }}
                data-ocid="profile.challenges.locked_note"
              >
                <Lock
                  className="w-4 h-4 shrink-0"
                  style={{ color: "oklch(var(--primary))" }}
                />
                <p className="text-sm text-foreground font-body">
                  Subscribe to save your challenge history
                </p>
              </div>
            )}
          </motion.div>
        )}

        {/* Membership */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.23, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.membership_section"
        >
          <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground mb-3">
            Membership
          </p>
          {tierLoading ? (
            // subscription reads null until Purchases.getCustomerInfo()
            // resolves on native — a real subscriber must never see "Free
            // Plan" / "Upgrade" flash here, so this stays a neutral
            // skeleton instead of branching on `subscription` early.
            <div
              className="rounded-2xl p-4 flex items-center justify-between gap-3 animate-pulse"
              style={{
                background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
              }}
              data-ocid="profile.membership.loading"
            >
              <div className="min-w-0 flex flex-col gap-2">
                <div
                  className="h-3.5 w-24 rounded-full"
                  style={{ background: "oklch(var(--s24) 0.01 var(--neutral-hue))" }}
                />
                <div
                  className="h-3 w-36 rounded-full"
                  style={{ background: "oklch(var(--s20) 0.01 var(--neutral-hue))" }}
                />
              </div>
              <div
                className="shrink-0 w-20 h-9 rounded-full"
                style={{ background: "oklch(var(--s22) 0.01 var(--neutral-hue))" }}
              />
            </div>
          ) : (
            <div
              className="rounded-2xl p-4 flex items-center justify-between gap-3"
              style={{
                background: subscription
                  ? "oklch(var(--a17) 0.04 var(--primary-h) / 0.3)"
                  : "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: subscription
                  ? "1px solid oklch(var(--primary) / 0.35)"
                  : "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
              }}
            >
              <div className="min-w-0">
                <p className="font-display font-bold text-sm text-foreground">
                  {subscription
                    ? `${getSubscriptionTier(subscription.tierId).label} Plan`
                    : "Free Plan"}
                </p>
                <p className="text-xs text-muted-foreground font-body mt-0.5">
                  {subscription
                    ? subscription.startedTrial
                      ? "Includes your 7-day free trial"
                      : "Active subscription"
                    : `${weeklyCardLimitFor(effectiveTier) ?? REGISTERED_WEEKLY_CARD_LIMIT} cards/week, no Pro decks`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ to: "/subscribe" })}
                className="shrink-0 px-4 h-9 rounded-full font-display font-bold text-xs tracking-wide transition-smooth hover:opacity-90 active:scale-[0.98]"
                style={
                  subscription
                    ? {
                        background: "transparent",
                        border: "1px solid oklch(var(--primary) / 0.4)",
                        color: "oklch(var(--primary))",
                      }
                    : {
                        background: "oklch(var(--primary-fill))",
                        color: "oklch(var(--t08) 0.005 var(--neutral-hue))",
                      }
                }
                data-ocid="profile.membership.manage_button"
              >
                {subscription ? "Manage" : "Upgrade"}
              </button>
            </div>
          )}
          <button
            type="button"
            id={RESTORE_PURCHASES_ANCHOR_ID}
            onClick={handleRestorePurchases}
            disabled={isRestoring}
            className="w-full mt-2 h-10 rounded-xl flex items-center justify-center gap-1.5 text-xs font-display font-bold uppercase tracking-wide text-muted-foreground hover:text-primary transition-smooth disabled:opacity-50 scroll-mt-6"
            data-ocid="profile.membership.restore_button"
          >
            <RotateCcw
              className={`w-3 h-3 ${isRestoring ? "animate-spin" : ""}`}
            />
            {isRestoring ? "Restoring…" : "Restore Purchases"}
          </button>
          <button
            type="button"
            onClick={openManageSubscriptions}
            className="w-full h-10 rounded-xl flex items-center justify-center gap-1.5 text-xs font-display font-bold uppercase tracking-wide text-muted-foreground hover:text-primary transition-smooth"
            data-ocid="profile.membership.manage_store_subscription_button"
          >
            Manage or cancel subscription
          </button>
        </motion.div>

        {/* Referrals */}
        {email && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.24, duration: 0.45 }}
            className="mb-6"
            data-ocid="profile.referral_section"
          >
            <div className="flex items-center gap-1.5 mb-3">
              <Gift className="w-3 h-3 text-muted-foreground" />
              <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
                Referrals
              </p>
            </div>
            <div
              className="rounded-2xl p-4"
              style={{
                background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
              }}
            >
              <p className="text-xs text-muted-foreground font-body mb-3 leading-snug">
                Share your code, you both get 10% off. Discounts stack up to
                50%.
              </p>
              <button
                type="button"
                onClick={handleCopyReferralCode}
                className="w-full h-12 rounded-xl flex items-center justify-between px-4 mb-3 transition-smooth hover:opacity-90"
                style={{
                  background: "oklch(var(--s13) 0.008 var(--neutral-hue))",
                  border: "1px dashed oklch(var(--primary) / 0.4)",
                }}
                data-ocid="profile.referral.copy_button"
              >
                <span className="font-display font-black text-sm tracking-widest text-ink">
                  {referralCode}
                </span>
                <span className="text-primary">
                  <ConfirmIcon
                    done={referralCopied}
                    icon={<Copy className="w-4 h-4" />}
                  />
                </span>
              </button>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-body">
                  {referralRecord?.successfulReferrals ?? 0} successful{" "}
                  {(referralRecord?.successfulReferrals ?? 0) === 1
                    ? "referral"
                    : "referrals"}
                </span>
                {referralDiscountPct > 0 && (
                  <span
                    className="flex items-center gap-1 text-xs font-display font-bold"
                    style={{ color: "oklch(var(--primary))" }}
                    data-ocid="profile.referral.discount_active"
                  >
                    <Sparkles className="w-3 h-3" />
                    {referralDiscountPct}% discount active
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* Workout history */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.history_section"
        >
          <p className="font-display font-bold text-xs uppercase tracking-widest mb-3 text-muted-foreground">
            Past Sessions
          </p>
          {pastSessions.length > 0 ? (
            <SessionCalendar sessions={pastSessions} />
          ) : (
            <div
              className="rounded-2xl px-5 py-8 text-center"
              style={{
                background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.4)",
              }}
              data-ocid="profile.history.empty_state"
            >
              <p className="font-display font-bold text-sm text-foreground mb-1">
                No workouts yet
              </p>
              <p className="text-xs text-muted-foreground font-body">
                Complete your first workout to see your history here.
              </p>
            </div>
          )}
        </motion.div>

        {/* Help */}
        {/* Appearance */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.appearance_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <Palette className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Appearance
            </p>
          </div>
          <div
            className="mb-2 grid grid-cols-2 gap-1 rounded-2xl p-1"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            role="group"
            aria-label="Theme"
          >
            {(
              [
                ["dark", "Dark", Moon],
                ["light", "Bright", Sun],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={themeMode === mode}
                onClick={() => {
                  applyMode(mode);
                  setThemeMode(mode);
                }}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-xl font-display font-bold text-sm transition-smooth",
                  themeMode === mode
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:opacity-80",
                )}
                data-ocid={`profile.theme_${mode}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigate({ to: "/palette-lab" })}
            className="w-full rounded-2xl flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            data-ocid="profile.palette_link"
          >
            <span className="flex items-center gap-3">
              <span className="flex -space-x-1" aria-hidden="true">
                {(
                  [
                    "primary",
                    "energy",
                    "prestige",
                    "pulse",
                    "highlight",
                  ] as const
                ).map((role) => (
                  <span
                    key={role}
                    className="w-4 h-4 rounded-full ring-2 ring-background"
                    style={{ background: `oklch(var(--${role}-fill))` }}
                  />
                ))}
              </span>
              <span className="font-display font-bold text-sm text-foreground">
                Colours
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </button>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.222, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.help_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <HelpCircle className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Help
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate({ to: "/faq" })}
            className="w-full rounded-2xl flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            data-ocid="profile.faq_link"
          >
            <span className="font-display font-bold text-sm text-foreground">
              FAQ &amp; Troubleshooting
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </button>
          <button
            type="button"
            onClick={() =>
              navigate({ to: "/welcome-tips", search: { from: "profile" } })
            }
            className="w-full mt-2 rounded-2xl flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            data-ocid="profile.app_tour_link"
          >
            <span className="font-display font-bold text-sm text-foreground">
              How MyBodyWeight works
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </button>
          <a
            href="mailto:mybodyweight@outlook.com?subject=MyBodyWeight%20problem%20report"
            className="w-full mt-2 rounded-2xl flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            data-ocid="profile.report_problem_link"
          >
            <span className="font-display font-bold text-sm text-foreground">
              Report a problem
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </a>
        </motion.div>

        {/* Legal */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.225, duration: 0.45 }}
          className="mb-6"
          data-ocid="profile.legal_section"
        >
          <div className="flex items-center gap-1.5 mb-3">
            <FileText className="w-3 h-3 text-muted-foreground" />
            <p className="font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">
              Legal
            </p>
          </div>
          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
          >
            <button
              type="button"
              onClick={openTermsOfUse}
              className="w-full flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
              data-ocid="profile.terms_link"
            >
              <span className="font-display font-bold text-sm text-foreground">
                Terms of Use
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
            </button>
            <button
              type="button"
              onClick={openPrivacyPolicy}
              className="w-full flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
              style={{
                borderTop:
                  "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)",
              }}
              data-ocid="profile.privacy_link"
            >
              <span className="font-display font-bold text-sm text-foreground">
                Privacy Policy
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
            </button>
            <button
              type="button"
              onClick={openSubscriptionTerms}
              className="w-full flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
              style={{
                borderTop:
                  "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)",
              }}
              data-ocid="profile.subscription_terms_link"
            >
              <span className="font-display font-bold text-sm text-foreground">
                Subscription Terms
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
            </button>
            {isLoggedIn && (
              <button
                type="button"
                onClick={() => setIsDeleteDialogOpen(true)}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 transition-smooth hover:opacity-80"
                style={{
                  borderTop:
                    "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)",
                }}
                data-ocid="profile.delete_account_button"
              >
                <span className="font-display font-bold text-sm text-destructive">
                  Delete Account
                </span>
                <Trash2 className="w-4 h-4 text-destructive/70" />
              </button>
            )}
          </div>
        </motion.div>

        {/* Auth CTA for guests */}
        {!isLoggedIn && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.4 }}
          >
            <Button
              className="w-full h-14 font-display font-black text-base tracking-wider rounded-2xl"
              style={{
                boxShadow:
                  "0 0 32px oklch(var(--primary-fill) / 0.28), 0 4px 16px oklch(0 0 0 / calc(0.25 * var(--shade)))",
              }}
              onClick={() => navigate({ to: "/onboarding/auth" })}
              data-ocid="profile.sign_in_button"
            >
              Sign In to Save Progress
            </Button>
          </motion.div>
        )}

        {/* Quick action to start workout */}
        {isLoggedIn && (
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.35 }}
            className="w-full rounded-2xl px-5 py-4 flex items-center gap-3 hover:border-primary/40 transition-smooth"
            style={{
              background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
              border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
            }}
            onClick={() => navigate({ to: "/decks" })}
            data-ocid="profile.start_workout_button"
          >
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: "oklch(var(--primary-fill) / 0.12)" }}
            >
              <Dumbbell
                className="w-4 h-4"
                style={{ color: "oklch(var(--primary))" }}
              />
            </div>
            <span className="font-display font-bold text-sm text-foreground flex-1 text-left">
              Start New Workout
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </motion.button>
        )}

      </div>

      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={(open) => !isDeleting && setIsDeleteDialogOpen(open)}
      >
        <AlertDialogContent data-ocid="profile.delete_account_dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  This permanently deletes your account, profile, workout
                  history, streaks, achievements, chats, and park photos you
                  uploaded. This can't be undone.
                </p>
                <p>
                  Deleting your account does <strong>not</strong> cancel a
                  subscription. Cancel it first in Google Play or the App Store
                  under Subscriptions.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={isDeleting}
              data-ocid="profile.delete_account_confirm_button"
            >
              {isDeleting ? "Deleting…" : "Delete permanently"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isLogoutDialogOpen}
        onOpenChange={(open) => !isLoggingOut && setIsLogoutDialogOpen(open)}
      >
        <AlertDialogContent data-ocid="profile.logout_dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Log out?</AlertDialogTitle>
            <AlertDialogDescription>
              Your progress is saved to your account. Sign in again to pick up
              where you left off.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLoggingOut}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleLogout}
              disabled={isLoggingOut}
              data-ocid="profile.logout_confirm_button"
            >
              {isLoggingOut ? "Logging out…" : "Log out"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Footer */}
      <footer className="relative z-10 px-5 pb-10 text-center mt-auto">
        <p className="text-xs text-muted-foreground font-body">
          © {new Date().getFullYear()} MyBodyWeight
        </p>
      </footer>
    </div>
  );
}
