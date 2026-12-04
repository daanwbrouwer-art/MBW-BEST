import { beforeEach, describe, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({
  listener: null as null | ((e: { url: string }) => void),
  launchUrl: undefined as undefined | { url: string },
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" },
}));
vi.mock("@capacitor/browser", () => ({
  Browser: { close: () => Promise.resolve(), open: () => Promise.resolve() },
}));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (_: string, cb: (e: { url: string }) => void) => {
      app.listener = cb;
      return Promise.resolve({ remove: () => {} });
    },
    getLaunchUrl: () => Promise.resolve(app.launchUrl),
  },
}));

import { installAuthLinks } from "./googleSignIn";

const LINK = "com.mybodyweight.app://auth-callback?code=abc";
const startSignIn = () => localStorage.setItem("mbw-google-flow", "f1");

describe("installAuthLinks", () => {
  beforeEach(() => {
    localStorage.clear();
    app.listener = null;
    app.launchUrl = undefined;
  });

  it("handles the link when Android relaunched the app (launch URL only)", async () => {
    startSignIn();
    app.launchUrl = { url: LINK };
    const open = vi.fn();
    installAuthLinks(open);
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith("abc", undefined));
  });

  it("handles a link once when it comes as launch URL and appUrlOpen", async () => {
    startSignIn();
    app.launchUrl = { url: LINK };
    const open = vi.fn();
    installAuthLinks(open);
    app.listener!({ url: LINK });
    await new Promise((r) => setTimeout(r, 0));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("ignores our link when no sign-in was started", async () => {
    app.launchUrl = { url: LINK };
    const open = vi.fn();
    installAuthLinks(open);
    app.listener!({ url: LINK });
    await new Promise((r) => setTimeout(r, 0));
    expect(open).not.toHaveBeenCalled();
  });
});
