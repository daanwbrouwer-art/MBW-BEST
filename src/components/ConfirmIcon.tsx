import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";

const MORPH = {
  initial: { opacity: 0, scale: 0.5, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
  exit: { opacity: 0, scale: 0.5, filter: "blur(4px)" },
  transition: { duration: 0.2 },
};

/** `icon` blurs into a tick that draws itself and pulses once when `done`. */
export function ConfirmIcon({
  done,
  icon,
}: { done: boolean; icon?: ReactNode }) {
  return (
    <motion.span
      className="relative inline-grid place-items-center w-4 h-4 shrink-0"
      initial={false}
      animate={{ scale: done ? [1, 1.35, 1] : 1 }}
      transition={{ duration: 0.4 }}
      aria-hidden="true"
    >
      <AnimatePresence initial={false}>
        {done ? (
          <motion.svg
            key="done"
            {...MORPH}
            viewBox="0 0 24 24"
            className="absolute inset-0 w-full h-full"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <title>Done</title>
            <motion.path
              d="M20 6 9 17l-5-5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.3, delay: 0.05 }}
            />
          </motion.svg>
        ) : icon ? (
          <motion.span
            key="icon"
            {...MORPH}
            className="absolute inset-0 grid place-items-center"
          >
            {icon}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.span>
  );
}

/** True for 1.6 s after `confirm()`. */
export function useConfirmed() {
  const [confirmed, setConfirmed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const confirm = () => {
    window.clearTimeout(timer.current);
    setConfirmed(true);
    timer.current = window.setTimeout(() => setConfirmed(false), 1600);
  };
  return [confirmed, confirm] as const;
}
