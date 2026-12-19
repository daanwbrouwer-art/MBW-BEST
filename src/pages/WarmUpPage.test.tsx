import { COMING_SOON_ILLUSTRATION } from "@/data/exerciseAssets";
import { WARM_UPS } from "@/data/warmups";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/hooks/use-onboarding", () => ({
  useOnboarding: () => ({ gender: "female" }),
}));

const { default: WarmUpPage } = await import("./WarmUpPage");
const { useWorkoutStore } = await import("@/store/workout");

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const $ = (sel: string) => host.querySelector<HTMLElement>(sel);
const click = (sel: string) =>
  act(() => {
    const el = $(sel);
    if (!el) throw new Error(`missing ${sel}`);
    el.click();
  });
const flex = (sel: string) => ($(sel)?.style.flex ?? "").split(" ")[0];

beforeEach(() => {
  navigate.mockReset();
  useWorkoutStore.setState({
    selectedCategory: null,
    selectedDifficulty: "Beginner",
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<WarmUpPage />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("WarmUpPage", () => {
  it("asks what to warm up for, with the 4 choices, and waits for a pick", () => {
    expect(host.textContent).toContain("What do you want to warm up for?");
    for (const c of ["UpperBody", "LowerBody", "Core", "FullBody"])
      expect($(`[data-ocid="warm-up.category.${c}"]`)).toBeTruthy();
    expect(
      ($('[data-ocid="warm-up.continue_button"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("walks choose → tips → cards → card viewer → after tips → start deck", () => {
    click('[data-ocid="warm-up.category.Core"]');
    click('[data-ocid="warm-up.continue_button"]');
    expect(host.textContent).toContain("What this Core warm-up prepares");
    expect(host.textContent).toContain("Breathe before you brace"); // Core, women
    expect(host.textContent).not.toContain("Knees follow your toes"); // that one is Lower Body only

    click('[data-ocid="warm-up.start_button"]');
    const moves = WARM_UPS.Core.female;
    const cards = host.querySelectorAll('[data-ocid^="warm-up.card."]');
    expect(cards.length).toBe(moves.length);
    // every card has a picture (library art or Coming Soon), its how-to under it, and no timer
    const srcs = [
      ...host.querySelectorAll('[data-ocid^="warm-up.card."] img'),
    ].map((i) => i.getAttribute("src"));
    expect(srcs.every(Boolean)).toBe(true);
    expect(srcs).toContain(COMING_SOON_ILLUSTRATION); // Neck & Shoulder Rolls has no art yet
    expect(srcs.some((s) => s?.startsWith("/assets/exercises/"))).toBe(true);
    expect(host.textContent).toContain(moves[1].steps[0]);
    expect(host.textContent).not.toMatch(/\d:\d\d/);

    // open card 2: picture ¾, text ¼
    click('[data-ocid="warm-up.card.1"]');
    expect($('[data-ocid="warm-up.viewer"]')?.getAttribute("aria-label")).toBe(
      moves[1].name,
    );
    expect(flex('[data-ocid="warm-up.viewer.picture"]')).toBe("3");
    expect(flex('[data-ocid="warm-up.viewer.text"]')).toBe("1");
    expect(
      $('[data-ocid="warm-up.viewer.text"]')?.getAttribute("aria-expanded"),
    ).toBe("false");

    // tap the text: ½ + ½
    click('[data-ocid="warm-up.viewer.text"]');
    expect(flex('[data-ocid="warm-up.viewer.picture"]')).toBe("2");
    expect(flex('[data-ocid="warm-up.viewer.text"]')).toBe("2");
    expect(
      $('[data-ocid="warm-up.viewer.text"]')?.getAttribute("aria-expanded"),
    ).toBe("true");
    for (const step of moves[1].steps)
      expect($('[data-ocid="warm-up.viewer"]')?.textContent).toContain(step);

    // tap the picture: back to ¾ + ¼
    click('[data-ocid="warm-up.viewer.picture"]');
    expect(flex('[data-ocid="warm-up.viewer.picture"]')).toBe("3");

    // next move, then close
    click('[aria-label="Next move"]');
    expect($('[data-ocid="warm-up.viewer"]')?.getAttribute("aria-label")).toBe(
      moves[2].name,
    );
    click('[aria-label="Close"]');

    click('[data-ocid="warm-up.done_button"]');
    expect(host.textContent).toContain("You're ready. Start now.");
    expect(host.textContent).toContain("Core tips");
    click('[data-ocid="warm-up.start_deck_button"]');
    expect(useWorkoutStore.getState().selectedCategory).toBe("Core");
    expect(navigate).toHaveBeenCalledWith({ to: "/workout/setup" });
  });

  it("pre-selects the deck the user already picked", () => {
    act(() => root.unmount());
    useWorkoutStore.setState({ selectedCategory: "LowerBody" });
    root = createRoot(host);
    act(() => root.render(<WarmUpPage />));
    expect(
      $('[data-ocid="warm-up.category.LowerBody"]')?.getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    expect(
      ($('[data-ocid="warm-up.continue_button"]') as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});
