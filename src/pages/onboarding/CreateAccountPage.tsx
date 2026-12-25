import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { openPrivacyPolicy, openTermsOfUse } from "@/lib/legal";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

function SocialButton({
  icon,
  label,
  onClick,
  ocid,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  ocid: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full h-14 rounded-full flex items-center justify-center gap-3 font-display font-bold text-sm tracking-wide transition-smooth hover:opacity-90 active:scale-[0.98]"
      style={{
        background: "oklch(0.96 0.002 var(--neutral-hue))",
        border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
        color: "oklch(0.16 0.01 var(--neutral-hue))",
      }}
      data-ocid={ocid}
    >
      <span className="text-lg leading-none" aria-hidden="true">
        {icon}
      </span>
      {label}
    </button>
  );
}

export default function CreateAccountPage() {
  const navigate = useNavigate();

  return (
    <div
      className="min-h-dvh flex flex-col max-w-[430px] mx-auto relative overflow-hidden bg-background"
      data-ocid="create-account.page"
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
          onClick={() => navigate({ to: "/onboarding/welcome" })}
          data-ocid="create-account.back_button"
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
          <div className="mb-10 text-center">
            <h1 className="font-display font-black text-3xl uppercase tracking-widest-custom leading-none text-ink mb-3">
              Almost there!
            </h1>
            <p className="font-body text-sm text-ink/45 leading-relaxed max-w-[300px] mx-auto">
              Create an account to save your progress and unlock more workouts
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <SocialButton
              icon="✉️"
              label="Continue with email"
              onClick={() =>
                navigate({ to: "/onboarding/create-account/email" })
              }
              ocid="create-account.email_button"
            />
            <GoogleSignInButton ocid="create-account.google_button" />
          </div>

          <p className="font-body text-xs text-ink/30 text-center mt-4">
            Nothing is shared without your permission.
          </p>

          <div className="flex-1 flex items-center justify-center">
            <p className="font-body text-sm text-ink/40 text-center">
              <button
                type="button"
                onClick={() => navigate({ to: "/onboarding/auth" })}
                className="font-bold text-primary transition-smooth hover:opacity-75"
                data-ocid="create-account.login_link"
              >
                I already have an account
              </button>
            </p>
          </div>

          <p className="font-body text-xs text-ink/30 text-center leading-relaxed">
            By creating an account, I agree to the MyBodyWeight{" "}
            <button
              type="button"
              onClick={openTermsOfUse}
              className="underline text-ink/45 hover:text-ink/70 transition-smooth"
              data-ocid="create-account.terms_link"
            >
              Terms of Use
            </button>{" "}
            and{" "}
            <button
              type="button"
              onClick={openPrivacyPolicy}
              className="underline text-ink/45 hover:text-ink/70 transition-smooth"
              data-ocid="create-account.privacy_link"
            >
              Privacy Policy
            </button>
            .
          </p>
        </motion.div>
      </div>
    </div>
  );
}
