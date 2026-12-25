import { hasUnseenUnlocks } from "@/lib/achievementEngine";
import { cn } from "@/lib/utils";
import { useWorkoutStore } from "@/store/workout";
import { useNavigate } from "@tanstack/react-router";
import { Home, MapPin, Trophy, User, Users } from "lucide-react";
import {
  motion,
  useMotionTemplate,
  useReducedMotion,
  useSpring,
} from "motion/react";
import { useEffect } from "react";

type TabPath =
  | "/home"
  | "/train-together"
  | "/achievements"
  | "/map"
  | "/profile";

interface NavItem {
  icon: React.ReactNode;
  label: string;
  to: TabPath;
  ocid: string;
  /** Four-colour deck: each area of the app owns a suit colour. */
  role: "primary" | "energy" | "prestige" | "pulse";
}

const ITEMS: NavItem[] = [
  {
    icon: <Home className="w-6 h-6" />,
    label: "Home",
    to: "/home",
    ocid: "bottom-nav.home_tab",
    role: "primary",
  },
  {
    icon: <Users className="w-6 h-6" />,
    label: "Together",
    to: "/train-together",
    ocid: "bottom-nav.together_tab",
    role: "pulse",
  },
  {
    icon: <Trophy className="w-6 h-6" />,
    label: "Awards",
    to: "/achievements",
    ocid: "bottom-nav.achievements_tab",
    role: "prestige",
  },
  {
    icon: <MapPin className="w-6 h-6" />,
    label: "Map",
    to: "/map",
    ocid: "bottom-nav.map_tab",
    role: "pulse",
  },
  {
    icon: <User className="w-6 h-6" />,
    label: "Profile",
    to: "/profile",
    ocid: "bottom-nav.profile_tab",
    role: "energy",
  },
];

/** Tab routes in nav order — the root layout uses this to show the nav and
 *  to pick the slide direction between tabs. */
export const NAV_TAB_PATHS: string[] = ITEMS.map((i) => i.to);

const SPRING = { stiffness: 420, damping: 34 };

/** How far the active icon rises, so it sits in the middle of the raised circle. */
const LIFT = 22;

/** Free space at both ends (% of the bar), so the circle clears the round corners. */
const INSET = 6;
const STEP = (100 - 2 * INSET) / ITEMS.length;

/** The bar looks like water: what is behind it bends a little. Only Chromium
 *  (Chrome, Android app) can bend a backdrop; other browsers get soft glass. */
const WATER_GLASS = navigator.userAgent.includes("Chrome/")
  ? "blur(2px) url(#nav-water) saturate(1.5)"
  : "blur(8px) saturate(1.5)";

interface BottomNavProps {
  /** Index into NAV_TAB_PATHS of the current tab. */
  activeIndex: number;
}

export function BottomNav({ activeIndex }: BottomNavProps) {
  const navigate = useNavigate();
  const guestMode = useWorkoutStore((s) => s.guestMode);
  const isEmailAuth = localStorage.getItem("mbw_user") !== null;
  const isGuest = guestMode && !isEmailAuth;
  const hasUnseenAchievements = hasUnseenUnlocks(isGuest);
  const activeRole = ITEMS[activeIndex]?.role ?? "primary";

  // One spring moves the raised circle and the notch it sits in together.
  const reduceMotion = useReducedMotion();
  const target = INSET + (activeIndex + 0.5) * STEP;
  const center = useSpring(target, SPRING);
  useEffect(() => {
    if (reduceMotion) center.jump(target);
    else center.set(target);
  }, [center, target, reduceMotion]);
  const left = useMotionTemplate`${center}%`;
  const notch = useMotionTemplate`radial-gradient(circle 31px at ${center}% 8px, transparent 30px, #000 31px)`;

  return (
    <nav
      className="fixed inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 14px)" }}
      aria-label="Bottom navigation"
    >
      {/* Floating glass pill. The shadow is on the outside box because the
          notch mask would cut it off the glass itself. */}
      <div
        className="pointer-events-auto relative w-full max-w-[398px] h-[60px] rounded-full"
        style={{
          boxShadow:
            "0 16px 40px -12px oklch(0 0 0 / calc(0.7 * var(--shade))), 0 2px 8px oklch(0 0 0 / calc(0.35 * var(--shade)))",
        }}
      >
        <svg aria-hidden="true" className="absolute h-0 w-0">
          <filter id="nav-water" colorInterpolationFilters="sRGB">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.012 0.045"
              numOctaves={2}
              seed={4}
              result="waves"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="waves"
              scale={26}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
        <motion.div
          aria-hidden
          className="absolute inset-0 overflow-hidden rounded-full"
          style={{
            background:
              "linear-gradient(180deg, oklch(var(--s26) 0.014 var(--neutral-hue) / 0.3), oklch(var(--s13) 0.012 var(--neutral-hue) / 0.42))",
            backdropFilter: WATER_GLASS,
            WebkitBackdropFilter: WATER_GLASS,
            border: "1px solid oklch(1 0 0 / 0.18)",
            boxShadow:
              "inset 0 1.5px 1px oklch(1 0 0 / 0.4), inset 0 -8px 14px -8px oklch(1 0 0 / 0.3), inset 0 0 12px oklch(1 0 0 / 0.08)",
            maskImage: notch,
            WebkitMaskImage: notch,
          }}
        >
          <div className="nav-water-light absolute inset-y-0 -inset-x-1/2" />
        </motion.div>
        {/* Raised circle, glowing in the active tab's suit colour */}
        <motion.span
          aria-hidden
          className="absolute -top-[18px] -ml-[26px] h-[52px] w-[52px] rounded-full pointer-events-none"
          style={{
            left,
            background: `radial-gradient(circle at 50% 25%, oklch(var(--s32) 0.03 var(--neutral-hue)), oklch(var(--s13) 0.012 var(--neutral-hue)))`,
            boxShadow: `inset 0 0 0 1.5px oklch(var(--${activeRole}-fill)), inset 0 0 14px oklch(var(--${activeRole}-fill) / 0.45), 0 0 22px oklch(var(--${activeRole}-fill) / 0.55)`,
            transition: "box-shadow 0.3s",
          }}
        />
        {/* Not padding on the pill: padding % would follow the window width. */}
        <div
          className="absolute inset-y-0 flex"
          style={{ left: `${INSET}%`, right: `${INSET}%` }}
        >
          {ITEMS.map((item, index) => {
            const isActive = index === activeIndex;
            return (
              <motion.button
                key={item.label}
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => navigate({ to: item.to })}
                className={cn(
                  "relative flex-1 min-w-0 flex items-center justify-center rounded-full text-ink transition-opacity duration-300",
                  isActive ? "" : "opacity-75 hover:opacity-100",
                )}
                aria-current={isActive ? "page" : undefined}
                data-ocid={item.ocid}
                aria-label={item.label}
              >
                <motion.span
                  className="relative"
                  initial={false}
                  animate={{ y: isActive ? -LIFT : 0 }}
                  transition={
                    reduceMotion ? { duration: 0 } : { type: "spring", ...SPRING }
                  }
                >
                  {item.icon}
                  {item.label === "Awards" && hasUnseenAchievements && (
                    <span
                      className="absolute -top-1 -right-1 w-2 h-2 rounded-full"
                      style={{
                        background: "oklch(var(--highlight-fill))",
                        boxShadow: "0 0 6px oklch(var(--highlight-fill))",
                      }}
                      data-ocid="bottom-nav.achievements_unseen_dot"
                    />
                  )}
                </motion.span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
