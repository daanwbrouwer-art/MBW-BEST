import { expect, it } from "vitest";
import { fullCue, shortCue } from "./cardCue";

const card = (specialInstruction?: string, more = {}) => ({
  exercise: "Reverse Crunch",
  specialInstruction,
  ...more,
});

it("leaves out what the picture already shows", () => {
  const c = card("pull knees to chest lifting hips off floor");
  expect(shortCue(c)).toBeUndefined();
  expect(fullCue(c)).toBe("pull knees to chest lifting hips off floor");
});
it("keeps seconds, counts and sides", () => {
  expect(shortCue(card("3 sec down"))).toBe("3 sec down");
  expect(shortCue(card("1 jump squat + 2 jump lunges = 1 rep"))).toContain(
    "= 1 rep",
  );
  expect(shortCue(card("knee to elbow, each side", { eachSide: true }))).toBe(
    "Knee to elbow, each side",
  );
});
it("always says each leg or side, once", () => {
  expect(shortCue(card("3 sec down", { eachLeg: true }))).toBe(
    "3 sec down, each leg",
  );
  expect(shortCue(card("drive knees to chest", { eachSide: true }))).toBe(
    "Each side",
  );
});
it("gives slow exercises their tempo", () => {
  expect(shortCue({ exercise: "Push-up Negative" })).toBe("5-sec descent");
});
