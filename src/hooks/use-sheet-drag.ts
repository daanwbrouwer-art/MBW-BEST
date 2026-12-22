import { type PanInfo, useDragControls } from "motion/react";
import type { PointerEvent } from "react";

/** Pull a bottom sheet down by its handle to close it; pulled up, it resists and springs back. */
export function useSheetDrag(onClose: () => void) {
  const dragControls = useDragControls();
  return {
    sheet: {
      drag: "y" as const,
      dragControls,
      dragListener: false, // only the handle drags, so the sheet's own content still scrolls
      dragConstraints: { top: 0, bottom: 0 },
      dragElastic: { top: 0.08, bottom: 0.8 },
      onDragEnd: (_: unknown, info: PanInfo) => {
        if (info.offset.y > 100 || info.velocity.y > 500) onClose();
      },
    },
    handle: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        // Captured, so letting go over the backdrop doesn't count as tapping it.
        e.currentTarget.setPointerCapture(e.pointerId);
        dragControls.start(e);
      },
      style: { touchAction: "none" as const, cursor: "grab" },
    },
  };
}
