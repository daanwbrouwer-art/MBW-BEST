// Online/offline for friends, and the progress they see on your profile.
// Progress lives on the phone (streak, achievements), so it is copied onto
// your own profile row; friends read it through get_friend_profile().
import { readUnlockedAchievementIds } from "@/lib/achievementEngine";
import { readStreak } from "@/lib/streak";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import type { Database } from "@/lib/database.types";
import { useEffect } from "react";

/** Seen within this long counts as online (the app pings every minute). */
export const ONLINE_WINDOW_MS = 3 * 60_000;

export function isOnline(lastSeenAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastSeenAt) return false;
  return now - Date.parse(lastSeenAt) < ONLINE_WINDOW_MS;
}

/** "Online", "5 min ago", "3 h ago", "2 days ago", or "Offline". */
export function lastSeenLabel(lastSeenAt: string | null | undefined, now = Date.now()): string {
  if (!lastSeenAt) return "Offline";
  if (isOnline(lastSeenAt, now)) return "Online";
  const min = Math.floor((now - Date.parse(lastSeenAt)) / 60_000);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

function isAccount(): boolean {
  return isSupabaseConfigured && localStorage.getItem("mbw_user") !== null;
}

async function updateOwnProfile(
  update: Database["public"]["Tables"]["profiles"]["Update"],
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) return;
  await supabase.from("profiles").update(update).eq("id", id);
}

/** Copies streak + unlocked achievements onto your profile for friends. */
export function syncPublicStats(): void {
  if (!isAccount()) return;
  const streak = readStreak(false);
  updateOwnProfile({
    current_streak: streak.current,
    longest_streak: streak.longest,
    unlocked_achievements: readUnlockedAchievementIds(false),
    last_seen_at: new Date().toISOString(),
  }).catch(() => {});
}

/** While the app is open and visible: marks you online once a minute. */
/** signedInKey: changes on sign-in/out, so the heartbeat restarts. */
export function usePresenceHeartbeat(signedInKey: unknown): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: restarts on sign-in/out on purpose
  useEffect(() => {
    if (!isAccount()) return;
    const ping = () => {
      if (document.visibilityState !== "visible") return;
      updateOwnProfile({ last_seen_at: new Date().toISOString() }).catch(() => {});
    };
    syncPublicStats();
    const timer = setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [signedInKey]);
}
