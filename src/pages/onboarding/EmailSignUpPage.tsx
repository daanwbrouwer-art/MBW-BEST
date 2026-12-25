import { Button } from "@/components/ui/button";
import { useActor } from "@/hooks/use-local-actor";
import {
  hasCompletedOnboarding,
  migrateGuestProgress,
} from "@/lib/completeSignup";
import { completeSignIn } from "@/lib/accountSession";
import { openPrivacyPolicy, openTermsOfUse } from "@/lib/legal";
import {
  PENDING_REFERRAL_KEY,
  ensureReferralCode,
  redeemReferralCode,
} from "@/lib/referral";
import { emailConfirmRedirect } from "@/lib/remoteBackend";
import { supabase } from "@/lib/supabaseClient";
import { useWorkoutStore } from "@/store/workout";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";

/** Minimum age to register — a conservative default covering GDPR Article 8's
 * "digital age of consent" range (13-16 depending on EU member state) and
 * broadly aligned with COPPA (13, US-only). Self-declared via the date
 * picker, same as every other app using this pattern — nothing server-side
 * currently re-verifies it (see the signup handler's own note). */
const MIN_SIGNUP_AGE = 16;

/** Latest birth date that's still >= MIN_SIGNUP_AGE today — used as the date input's `max` so the picker itself won't offer a too-young date, in addition to the explicit validate() check below (belt and suspenders: `max` alone doesn't stop a manually-typed date on every browser/platform). */
function maxBirthDateFor16(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - MIN_SIGNUP_AGE);
  return d.toISOString().slice(0, 10);
}

function isAtLeast16(birthDateStr: string): boolean {
  const birth = new Date(birthDateStr);
  if (Number.isNaN(birth.getTime())) return false;
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - MIN_SIGNUP_AGE);
  return birth <= cutoff;
}

export default function EmailSignUpPage() {
  const navigate = useNavigate();
  const { actor } = useActor();
  const setGuestMode = useWorkoutStore((s) => s.setGuestMode);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [awaitingEmail, setAwaitingEmail] = useState(false);
  const [resent, setResent] = useState("");

  const validate = () => {
    if (!username || username.length < 3 || username.length > 20) {
      return "Username must be 3-20 characters";
    }
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return "Username can only contain letters, numbers, and underscores";
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return "Please enter a valid email address";
    }
    if (!password || password.length < 8) {
      return "Password must be at least 8 characters";
    }
    if (password !== confirmPassword) {
      return "Passwords do not match";
    }
    if (!birthDate) {
      return "Please enter your date of birth";
    }
    if (!isAtLeast16(birthDate)) {
      return `You must be at least ${MIN_SIGNUP_AGE} to create an account`;
    }
    if (!agreedToTerms) {
      return "You must agree to the Terms of Use and Privacy Policy to continue";
    }
    return "";
  };

  const finishSignIn = async (user: unknown) => {
    // Clears a previous account's leftovers, copies the guest's
    // progress onto the new account, then links RevenueCat and syncs
    // (so the copied onboarding answers are uploaded right away).
    await completeSignIn(user as never, {
      isNewAccount: true,
      afterLocalSetup: migrateGuestProgress,
    });
    ensureReferralCode(email);
    if (referralCode.trim()) redeemReferralCode(email, referralCode);
    localStorage.removeItem(PENDING_REFERRAL_KEY);
    setGuestMode(false);
    navigate({
      to: hasCompletedOnboarding() ? "/home" : "/onboarding",
      replace: true,
    });
  };

  // Waiting for the confirmation link: try to sign in whenever the user comes
  // back to the app, and every few seconds while it's open.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs per waiting period
  useEffect(() => {
    if (!awaitingEmail) return;
    let busy = false;
    let done = false;
    const tryLogin = async () => {
      if (busy || done || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const r = await (actor as any).loginUser(email, password);
        if ("ok" in r && !done) {
          done = true;
          await finishSignIn(r.ok);
        }
      } catch {
        // offline: the next try will do
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(tryLogin, 4000);
    document.addEventListener("visibilitychange", tryLogin);
    return () => {
      done = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tryLogin);
    };
  }, [awaitingEmail]);

  const resendEmail = async () => {
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
      // Without this the resent link goes to the shop website.
      options: { emailRedirectTo: emailConfirmRedirect() },
    });
    setResent(resendError ? resendError.message : "Sent again. Check your inbox and spam folder.");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError("");
    setIsLoading(true);
    try {
      // Usernames are unique (case-insensitive). Ask first, so the user can
      // pick another instead of getting a silently changed name.
      const { data: available, error: availabilityError } = await supabase.rpc(
        "username_available",
        { p_username: username },
      );
      if (!availabilityError && available === false) {
        setError("That username is taken. Try another one.");
        return;
      }
      const result = await (actor as any).registerUser(
        username,
        email,
        password,
      );
      if ("ok" in result) {
        const loginResult = await (actor as any).loginUser(email, password);
        if ("ok" in loginResult) {
          await finishSignIn(loginResult.ok);
        } else if (/not confirmed/i.test(loginResult.err ?? "")) {
          // Email confirmation is on: wait here, signed in as soon as the
          // link is tapped (see the effect below).
          // The link may finish the sign-up in another tab: leave the code there.
          if (referralCode.trim())
            localStorage.setItem(PENDING_REFERRAL_KEY, referralCode.trim());
          setAwaitingEmail(true);
        } else {
          // Account was created, but the immediate sign-in failed (e.g. the
          // project requires email confirmation, or a transient network
          // error). Previously this fell through and navigated forward
          // anyway with no session and no mbw_user set, leaving the user
          // stuck on a page that assumed they were logged in. Send them to
          // manual sign-in instead, with a clear reason.
          setError(
            loginResult.err ||
              "Account created, but sign-in didn't complete. Please sign in.",
          );
          navigate({ to: "/onboarding/auth" });
        }
      } else {
        setError(result.err || "Registration failed. Please try again.");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  if (awaitingEmail) {
    return (
      <div
        className="min-h-dvh flex flex-col justify-center max-w-[430px] mx-auto px-6 bg-background text-center"
        data-ocid="email-signup.check_email"
      >
        <h1 className="font-display font-black text-3xl uppercase tracking-widest-custom leading-none text-ink mb-4">
          CHECK YOUR EMAIL
        </h1>
        <p className="font-body text-sm text-ink/70 leading-relaxed mb-2">
          We sent a link to <span className="text-ink font-semibold">{email}</span>.
          Tap it, then come back here: you'll be signed in automatically.
        </p>
        <p className="font-body text-sm text-ink/50 leading-relaxed mb-8">
          No email after a minute? Look in your spam or junk folder.
        </p>
        <Button
          variant="outline"
          className="h-12 rounded-2xl font-display font-bold uppercase tracking-widest mb-3"
          onClick={resendEmail}
          data-ocid="email-signup.resend_button"
        >
          Send the email again
        </Button>
        {resent && (
          <output className="block font-body text-xs text-ink/60 mb-3">
            {resent}
          </output>
        )}
        <button
          type="button"
          className="font-body text-sm text-ink/50 underline min-h-[44px]"
          onClick={() => navigate({ to: "/onboarding/auth" })}
          data-ocid="email-signup.go_signin"
        >
          I already confirmed: sign in
        </button>
      </div>
    );
  }

  return (
    <div
      className="min-h-dvh flex flex-col max-w-[430px] mx-auto relative overflow-hidden bg-background"
      data-ocid="email-signup.page"
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 80% 40% at 50% 0%, oklch(var(--a22) 0.04 var(--primary-h) / 0.2) 0%, transparent 55%)",
        }}
      />

      <header className="relative z-10 flex items-center justify-between px-5 pt-12 pb-2">
        <button
          type="button"
          className="w-10 h-10 rounded-2xl bg-card/60 border border-border/40 flex items-center justify-center text-ink/50 hover:text-ink hover:border-primary/40 transition-smooth"
          onClick={() => navigate({ to: "/onboarding/create-account" })}
          data-ocid="email-signup.back_button"
          aria-label="Go back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <img
          src="/assets/images/mbw-logo-white-icon.webp"
          alt="MyBodyWeight"
          className="w-10 h-10 object-contain"
          style={{
            filter: "drop-shadow(0 0 10px oklch(var(--primary-fill) / 0.3))",
          }}
        />
        <div className="w-10" />
      </header>

      <div className="relative z-10 flex flex-col flex-1 px-6 pt-6 pb-10">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col flex-1"
        >
          <div className="mb-8">
            <h1 className="font-display font-black text-3xl uppercase tracking-widest-custom leading-none text-ink mb-1">
              CREATE YOUR ACCOUNT
            </h1>
            <p className="font-body text-sm text-ink/45 leading-relaxed">
              Join the movement. Start your journey.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1">
            <div className="mb-4">
              <label
                htmlFor="create-username"
                className="font-display text-xs font-bold uppercase tracking-widest text-ink/50 mb-2 block"
              >
                Username
              </label>
              <div
                className="w-full h-14 rounded-2xl flex items-center px-4 gap-3 transition-smooth focus-within:border-primary/60"
                style={{
                  background: "oklch(var(--s17) 0.012 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b28) 0.01 var(--neutral-hue))",
                }}
              >
                <svg
                  width="14"
                  height="16"
                  viewBox="0 0 16 18"
                  fill="none"
                  className="shrink-0"
                  role="img"
                  aria-hidden="true"
                  style={{ color: "oklch(var(--t55) 0.008 var(--neutral-hue))" }}
                >
                  <circle
                    cx="8"
                    cy="6"
                    r="4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M1 17c0-3.866 3.134-7 7-7s7 3.134 7 7"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <input
                  id="create-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="athlete_name"
                  className="flex-1 bg-transparent font-body text-sm text-ink placeholder:text-ink/25 outline-none"
                  data-ocid="email-signup.username_input"
                  autoComplete="username"
                />
              </div>
            </div>

            <div className="mb-4">
              <label
                htmlFor="create-email"
                className="font-display text-xs font-bold uppercase tracking-widest text-ink/50 mb-2 block"
              >
                Email
              </label>
              <div
                className="w-full h-14 rounded-2xl flex items-center px-4 gap-3 transition-smooth focus-within:border-primary/60"
                style={{
                  background: "oklch(var(--s17) 0.012 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b28) 0.01 var(--neutral-hue))",
                }}
              >
                <svg
                  width="16"
                  height="12"
                  viewBox="0 0 18 14"
                  fill="none"
                  className="shrink-0"
                  role="img"
                  aria-hidden="true"
                  style={{ color: "oklch(var(--t55) 0.008 var(--neutral-hue))" }}
                >
                  <path
                    d="M1 1h16v12H1V1zm0 0l8 7 8-7"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <input
                  id="create-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="flex-1 bg-transparent font-body text-sm text-ink placeholder:text-ink/25 outline-none"
                  data-ocid="email-signup.email_input"
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="mb-4">
              <label
                htmlFor="create-password"
                className="font-display text-xs font-bold uppercase tracking-widest text-ink/50 mb-2 block"
              >
                Password
              </label>
              <div
                className="w-full h-14 rounded-2xl flex items-center px-4 gap-3 transition-smooth focus-within:border-primary/60"
                style={{
                  background: "oklch(var(--s17) 0.012 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b28) 0.01 var(--neutral-hue))",
                }}
              >
                <svg
                  width="14"
                  height="16"
                  viewBox="0 0 14 18"
                  fill="none"
                  className="shrink-0"
                  role="img"
                  aria-hidden="true"
                  style={{ color: "oklch(var(--t55) 0.008 var(--neutral-hue))" }}
                >
                  <rect
                    x="1"
                    y="7"
                    width="12"
                    height="10"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M4 7V5a3 3 0 1 1 6 0v2"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <input
                  id="create-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="flex-1 bg-transparent font-body text-sm text-ink placeholder:text-ink/25 outline-none"
                  data-ocid="email-signup.password_input"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="shrink-0 text-ink/30 hover:text-ink/60 transition-smooth"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="mb-6">
              <label
                htmlFor="create-confirm"
                className="font-display text-xs font-bold uppercase tracking-widest text-ink/50 mb-2 block"
              >
                Confirm Password
              </label>
              <div
                className="w-full h-14 rounded-2xl flex items-center px-4 gap-3 transition-smooth focus-within:border-primary/60"
                style={{
                  background: "oklch(var(--s17) 0.012 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b28) 0.01 var(--neutral-hue))",
                }}
              >
                <svg
                  width="14"
                  height="16"
                  viewBox="0 0 14 18"
                  fill="none"
                  className="shrink-0"
                  role="img"
                  aria-hidden="true"
                  style={{ color: "oklch(var(--t55) 0.008 var(--neutral-hue))" }}
                >
                  <rect
                    x="1"
                    y="7"
                    width="12"
                    height="10"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M4 7V5a3 3 0 1 1 6 0v2"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <input
                  id="create-confirm"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="flex-1 bg-transparent font-body text-sm text-ink placeholder:text-ink/25 outline-none"
                  data-ocid="email-signup.confirm_password_input"
                  autoComplete="new-password"
                />
              </div>
            </div>

            <div className="mb-6">
              <label
                htmlFor="create-dob"
                className="font-display text-xs font-bold uppercase tracking-widest text-ink/50 mb-2 block"
              >
                Date of birth
              </label>
              <div
                className="w-full h-14 rounded-2xl flex items-center px-4 gap-3 transition-smooth focus-within:border-primary/60"
                style={{
                  background: "oklch(var(--a17) 0.012 260)",
                  border: "1px solid oklch(var(--b28) 0.01 260)",
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 18 18"
                  fill="none"
                  className="shrink-0"
                  role="img"
                  aria-hidden="true"
                  style={{ color: "oklch(var(--t55) 0.008 260)" }}
                >
                  <rect
                    x="1.5"
                    y="3"
                    width="15"
                    height="13.5"
                    rx="1.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M1.5 7h15M5.5 1.5v3M12.5 1.5v3"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <input
                  id="create-dob"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  max={maxBirthDateFor16()}
                  className="flex-1 bg-transparent font-body text-sm text-ink outline-none"
                  data-ocid="email-signup.birth_date_input"
                />
              </div>
              <p className="text-xs text-ink/30 font-body mt-2">
                You must be 16 or older to create an account.
              </p>
            </div>

            <div className="mb-6">
              <label
                htmlFor="create-referral"
                className="font-display text-xs font-bold uppercase tracking-widest text-ink/50 mb-2 block"
              >
                Referral code (optional)
              </label>
              <div
                className="w-full h-14 rounded-2xl flex items-center px-4 gap-3 transition-smooth focus-within:border-primary/60"
                style={{
                  background: "oklch(var(--s17) 0.012 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b28) 0.01 var(--neutral-hue))",
                }}
              >
                <input
                  id="create-referral"
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value)}
                  placeholder="MBW-XXXXXX"
                  className="flex-1 bg-transparent font-body text-sm text-ink placeholder:text-ink/25 outline-none uppercase"
                  data-ocid="email-signup.referral_input"
                />
              </div>
              <p className="text-xs text-ink/30 font-body mt-2">
                Have a friend's code? Get 10% off your first payment.
              </p>
            </div>

            {/* Not wrapped in <label> — a nested <button> (the Terms/Privacy
                links) inside a <label> would also toggle the checkbox on
                click in most browsers, since label click-forwarding applies
                to interactive descendants too. Explicit htmlFor avoids that
                footgun while keeping the checkbox click target accessible. */}
            <div
              className="mb-6 flex items-start gap-3"
              data-ocid="email-signup.terms_consent_row"
            >
              <input
                id="create-terms-consent"
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 shrink-0 accent-primary cursor-pointer"
                data-ocid="email-signup.terms_consent_checkbox"
              />
              <label
                htmlFor="create-terms-consent"
                className="font-body text-xs text-ink/50 leading-relaxed cursor-pointer"
              >
                I agree to the{" "}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    openTermsOfUse();
                  }}
                  className="underline text-ink/70 hover:text-ink transition-smooth"
                  data-ocid="email-signup.terms_link"
                >
                  Terms of Use
                </button>{" "}
                and{" "}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    openPrivacyPolicy();
                  }}
                  className="underline text-ink/70 hover:text-ink transition-smooth"
                  data-ocid="email-signup.privacy_link"
                >
                  Privacy Policy
                </button>
                .
              </label>
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-5 px-4 py-3 rounded-xl text-center"
                style={{
                  background: "oklch(var(--a25) 0.04 25 / 0.3)",
                  border: "1px solid oklch(var(--t55) 0.15 25 / 0.4)",
                }}
                data-ocid="email-signup.error_state"
              >
                <p
                  className="font-body text-sm"
                  style={{ color: "oklch(var(--t75) 0.12 25)" }}
                >
                  {error}
                </p>
              </motion.div>
            )}

            <Button
              type="submit"
              className="w-full h-14 font-display font-black text-sm tracking-widest-custom rounded-full uppercase mb-4 mt-auto"
              style={{
                boxShadow:
                  "0 0 32px oklch(var(--primary-fill) / 0.3), 0 4px 16px oklch(0 0 0 / calc(0.25 * var(--shade)))",
              }}
              disabled={isLoading}
              data-ocid="email-signup.submit_button"
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  Creating...
                </span>
              ) : (
                "Create Account"
              )}
            </Button>

            <p className="font-body text-sm text-ink/40 text-center">
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => navigate({ to: "/onboarding/auth" })}
                className="font-bold text-primary transition-smooth hover:opacity-75"
                data-ocid="email-signup.login_link"
              >
                Sign In
              </button>
            </p>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
