import { Button } from "@/components/ui/button";
import { useActor } from "@/hooks/use-local-actor";
import { completeSignIn } from "@/lib/accountSession";
import {
  hasCompletedOnboarding,
  migrateGuestProgress,
} from "@/lib/completeSignup";
import {
  PENDING_REFERRAL_KEY,
  ensureReferralCode,
  redeemReferralCode,
} from "@/lib/referral";
import { supabase } from "@/lib/supabaseClient";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

/**
 * Where the link in the sign-up email lands in the browser version. Supabase
 * puts the new session in the URL and the client picks it up on load; this
 * page finishes the sign-in and moves on.
 */
export default function VerifyEmailConfirmationPage() {
  const navigate = useNavigate();
  const { actor } = useActor();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const finish = async () => {
      // The tab they signed up in may have finished already.
      if (localStorage.getItem("mbw_user") !== null) {
        navigate({ to: "/home", replace: true });
        return;
      }
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user || user.is_anonymous) {
        setFailed(true);
        return;
      }
      const result = await actor.getMyProfile();
      if (result.__kind__ === "err") throw new Error(result.err);
      await completeSignIn(result.ok, {
        isNewAccount: true,
        afterLocalSetup: migrateGuestProgress,
      });
      if (user.email) {
        ensureReferralCode(user.email);
        const code = localStorage.getItem(PENDING_REFERRAL_KEY);
        if (code) redeemReferralCode(user.email, code);
      }
      localStorage.removeItem(PENDING_REFERRAL_KEY);
      navigate({
        to: hasCompletedOnboarding() ? "/home" : "/onboarding",
        replace: true,
      });
    };
    finish().catch((err) => {
      console.warn("Finishing the email confirmation failed:", err);
      setFailed(true);
    });
  }, [actor, navigate]);

  return (
    <div
      className="min-h-dvh flex flex-col items-center justify-center gap-6 px-6 max-w-[430px] mx-auto bg-background text-center"
      data-ocid="verify-email-confirmation.page"
    >
      {failed ? (
        <>
          <p role="alert" className="font-body text-sm text-white/70">
            This link was already used or has expired. If you confirmed your
            email before, just sign in.
          </p>
          <Button
            className="h-14 px-8 rounded-full font-display font-black text-sm uppercase tracking-widest-custom"
            onClick={() => navigate({ to: "/onboarding/auth", replace: true })}
            data-ocid="verify-email-confirmation.back_to_login_button"
          >
            Sign in
          </Button>
        </>
      ) : (
        <>
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <output className="font-body text-sm text-white/50">
            Email confirmed. Signing you in...
          </output>
        </>
      )}
    </div>
  );
}
