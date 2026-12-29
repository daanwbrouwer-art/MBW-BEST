import { trimBox } from "@/lib/trimBox";
import { useEffect, useReducer } from "react";

const SCALE = 4;
const boxes = new Map<string, string>();

function measure(img: HTMLImageElement): string {
  const { naturalWidth: W, naturalHeight: H } = img;
  const w = Math.max(1, Math.round(W / SCALE));
  const h = Math.max(1, Math.round(H / SCALE));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return `0 0 ${W} ${H}`;
  ctx.drawImage(img, 0, 0, w, h);
  const [x, y, bw, bh] = trimBox(ctx.getImageData(0, 0, w, h).data, w, h);
  return [(x * W) / w, (y * H) / h, (bw * W) / w, (bh * H) / h].join(" ");
}

/**
 * An exercise drawing without the empty border around it, as big as its
 * container allows. An SVG viewBox does the cropping, so the files stay as
 * they are.
 */
export function ExercisePicture({
  src,
  alt,
  className,
  onError,
}: {
  src: string;
  alt: string;
  className?: string;
  onError?: () => void;
}) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const box = boxes.get(src);

  useEffect(() => {
    if (boxes.has(src)) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      boxes.set(src, measure(img));
      if (live) redraw();
    };
    img.src = src;
    return () => {
      live = false;
    };
  }, [src]);

  return (
    <svg
      viewBox={box ?? "0 0 725 1080"}
      className={className}
      style={{ width: "100%", height: "100%", display: "block" }}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      {/* No width/height: the drawing keeps its own size, which the viewBox crops. */}
      <image
        href={src}
        visibility={box ? undefined : "hidden"}
        onError={onError}
      />
    </svg>
  );
}
