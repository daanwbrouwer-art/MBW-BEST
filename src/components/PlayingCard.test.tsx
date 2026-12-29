import { Rank, Suit } from "@/backend";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/hooks/use-onboarding", () => ({
  useOnboarding: () => ({ gender: "male" }),
}));
const { PlayingCard } = await import("./PlayingCard");

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it("shows the deck card's own picture, not the name lookup's", () => {
  // The name lookup has no entry for this one and says "coming soon".
  const imageUrl = "/assets/exercises/decks/male_ub_beg_wall_shoulder_tap.webp";
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <PlayingCard
        card={{
          id: 0n,
          deckId: 0n,
          rank: Rank.Four,
          suit: Suit.Hearts,
          exercise: "Wall Shoulder Tap",
          imageUrl,
          repSpec: { __kind__: "Fixed", Fixed: 4n },
          videoUrl: "",
        }}
      />,
    ),
  );
  const img = host.querySelector('svg[aria-label="Wall Shoulder Tap"] image');
  expect(img?.getAttribute("href")).toBe(imageUrl);
  act(() => root.unmount());
});
