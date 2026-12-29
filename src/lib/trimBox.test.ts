import { expect, it } from "vitest";
import { trimBox } from "./trimBox";

const picture = (dark: [number, number][], alpha = 255) => {
  const px = new Uint8ClampedArray(20 * 20 * 4).fill(255);
  for (const [x, y] of dark) px.set([40, 40, 40, alpha], (y * 20 + x) * 4);
  return px;
};

it("keeps the drawing plus a little air", () => {
  expect(
    trimBox(
      picture([
        [5, 6],
        [12, 14],
      ]),
      20,
      20,
    ),
  ).toEqual([4, 5, 10, 11]);
});
it("never goes outside the picture", () => {
  expect(
    trimBox(
      picture([
        [0, 0],
        [19, 19],
      ]),
      20,
      20,
    ),
  ).toEqual([0, 0, 20, 20]);
});
it("ignores see-through specks and shows an empty picture whole", () => {
  expect(trimBox(picture([[5, 6]], 10), 20, 20)).toEqual([0, 0, 20, 20]);
});
