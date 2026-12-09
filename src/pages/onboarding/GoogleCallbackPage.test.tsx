import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({
  navigate: vi.fn(),
  finishGoogleSignIn: vi.fn(),
  completeSignIn: vi.fn(() => Promise.resolve()),
  migrateGuestProgress: vi.fn(),
  isNew: false,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => m.navigate,
  useSearch: () => ({ code: "code-1", sb_flow_id: "flow-1" }),
}));
vi.mock("@/hooks/use-local-actor", () => ({
  useActor: () => ({
    actor: { getMyProfile: () => Promise.resolve({ __kind__: "ok", ok: { username: "u" } }) },
  }),
}));
vi.mock("@/lib/googleSignIn", () => ({
  finishGoogleSignIn: m.finishGoogleSignIn,
  isNewAccount: () => m.isNew,
}));
vi.mock("@/lib/accountSession", () => ({ completeSignIn: m.completeSignIn }));
vi.mock("@/lib/completeSignup", () => ({
  hasCompletedOnboarding: () => false,
  migrateGuestProgress: m.migrateGuestProgress,
}));

import GoogleCallbackPage from "./GoogleCallbackPage";

async function renderPage() {
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<GoogleCallbackPage />));
  await vi.waitFor(() => expect(m.navigate).toHaveBeenCalled());
  root.unmount();
}

describe("GoogleCallbackPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    m.finishGoogleSignIn.mockResolvedValue({ id: "user-1" });
  });

  it("a new Google account finishes as a sign-up and goes to onboarding", async () => {
    m.isNew = true;
    await renderPage();
    expect(m.finishGoogleSignIn).toHaveBeenCalledWith("code-1", "flow-1");
    expect(m.completeSignIn).toHaveBeenCalledWith(
      { username: "u" },
      { isNewAccount: true, afterLocalSetup: m.migrateGuestProgress },
    );
    expect(m.navigate).toHaveBeenCalledWith({ to: "/onboarding", replace: true });
  });

  it("an existing account finishes as a sign-in and skips onboarding", async () => {
    m.isNew = false;
    await renderPage();
    expect(m.completeSignIn).toHaveBeenCalledWith({ username: "u" });
    expect(m.navigate).toHaveBeenCalledWith({ to: "/welcome-tips", replace: true });
  });
});
