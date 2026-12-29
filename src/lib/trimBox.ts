/** Air kept around the drawing, as a share of the picture's longest side. */
const MARGIN = 0.015;

/**
 * [x, y, width, height] of the drawing inside a picture, leaving out the
 * see-through or near-white border. Takes RGBA pixels.
 */
export function trimBox(
  px: ArrayLike<number>,
  w: number,
  h: number,
): [number, number, number, number] {
  let left = w;
  let top = h;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] < 40) continue;
      if (Math.min(px[i], px[i + 1], px[i + 2]) > 235) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return [0, 0, w, h];
  const m = Math.ceil(Math.max(w, h) * MARGIN);
  const x0 = Math.max(0, left - m);
  const y0 = Math.max(0, top - m);
  return [
    x0,
    y0,
    Math.min(w, right + 1 + m) - x0,
    Math.min(h, bottom + 1 + m) - y0,
  ];
}
