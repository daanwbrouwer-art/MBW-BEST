import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({
  navigate: vi.fn(),
  getSession: vi.fn(),
  completeSignIn: vi.fn(() => Promise.resolve()),
  migrateGuestProgress: vi.fn(),
  redeem: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => m.navigate }));
vi.mock("@/hooks/use-local-actor", () => {
  const actor = { getMyProfile: () => Promise.resolve({ __kind__: "ok", ok: { username: "u" } }) };
  return { useActor: () => ({ actor }) };
});
vi.mock("@/lib/supabaseClient", () => ({ supabase: { auth: { getSession: m.getSession } } }));
vi.mock("@/lib/accountSession", () => ({ completeSignIn: m.completeSignIn }));
vi.mock("@/lib/completeSignup", () => ({
  hasCompletedOnboarding: () => false,
  migrateGuestProgress: m.migrateGuestProgress,
}));
vi.mock("@/lib/referral", () => ({
  PENDING_REFERRAL_KEY: "mbw_pending_referral",
  ensureReferralCode: vi.fn(),
  redeemReferralCode: m.redeem,
}));

import VerifyEmailConfirmationPage from "./VerifyEmailConfirmationPage";

async function renderPage() {
  const el = document.createElement("div");
  const root = createRoot(el);
  await act(async () => root.render(<VerifyEmailConfirmationPage />));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return el;
}

describe("VerifyEmailConfirmationPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    m.getSession.mockResolvedValue({ data: { session: { user: { id: "1", email: "a@b.c" } } } });
  });

  it("signs the new account in and continues to onboarding", async () => {
    localStorage.setItem("mbw_pending_referral", "FRIEND1");
    await renderPage();
    expect(m.completeSignIn).toHaveBeenCalledWith(
      { username: "u" },
      { isNewAccount: true, afterLocalSetup: m.migrateGuestProgress },
    );
    expect(m.redeem).toHaveBeenCalledWith("a@b.c", "FRIEND1");
    expect(m.navigate).toHaveBeenCalledWith({ to: "/onboarding", replace: true });
  });

  it("an expired link offers signing in", async () => {
    m.getSession.mockResolvedValue({ data: { session: null } });
    const el = await renderPage();
    expect(el.textContent).toContain("already used or has expired");
    expect(m.completeSignIn).not.toHaveBeenCalled();
  });

  it("leaves someone who is already signed in alone", async () => {
    localStorage.setItem("mbw_user", "{}");
    await renderPage();
    expect(m.completeSignIn).not.toHaveBeenCalled();
    expect(m.navigate).toHaveBeenCalledWith({ to: "/home", replace: true });
  });
});
