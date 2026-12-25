// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { applyMode, getStoredMode } from "@/theme/mode";

const classes = () => [...document.documentElement.classList];

describe("theme mode", () => {
  beforeEach(() => localStorage.clear());

  it("is dark until the user picks bright", () => {
    expect(getStoredMode()).toBe("dark");
    applyMode(getStoredMode(), false);
    expect(classes()).toEqual(["dark"]);
  });
  it("remembers bright, and going back to dark", () => {
    applyMode("light");
    expect(getStoredMode()).toBe("light");
    expect(classes()).toEqual(["light"]);
    applyMode("dark");
    expect(getStoredMode()).toBe("dark");
    expect(classes()).toEqual(["dark"]);
  });
});
