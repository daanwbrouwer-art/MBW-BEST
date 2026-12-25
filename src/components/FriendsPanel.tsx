// Train Together > Friends: who's online, pick who to train with, and tap a
// friend to see their progress.
import { Button } from "@/components/ui/button";
import { dayKey, deckTitle } from "@/lib/pastSessions";
import { isOnline, lastSeenLabel } from "@/lib/presence";
import {
  type FriendPresence,
  createTrainTogetherParty,
  getFriendProfile,
  inviteToParty,
  listFriendsPresence,
} from "@/lib/trainTogetherBackend";
import { formatHeld } from "@/lib/utils";
import { ALL_ACHIEVEMENTS, CATEGORY_META } from "@/types/achievements";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronRight, Flame, Trophy, Users, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";

/** A party is 2-4 people including you. */
const MAX_PICKS = 3;

function Dot({ online }: { online: boolean }) {
  return (
    <span
      className="w-2.5 h-2.5 rounded-full shrink-0"
      style={{
        background: online ? "oklch(0.78 0.2 145)" : "oklch(var(--s45) 0.008 var(--neutral-hue))",
        boxShadow: online ? "0 0 8px oklch(var(--t78) 0.2 145 / 0.7)" : undefined,
      }}
      aria-hidden="true"
    />
  );
}

function Avatar({ name, online }: { name: string; online: boolean }) {
  return (
    <span className="relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-pulse/15 text-pulse font-display font-black text-sm uppercase">
      {name.slice(0, 1)}
      <span className="absolute -bottom-0.5 -right-0.5 rounded-full p-0.5 bg-background">
        <Dot online={online} />
      </span>
    </span>
  );
}

/** Creates a party and invites `people`, then opens the waiting room. */
function useStartParty() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (people: FriendPresence[]) => {
      const session = await createTrainTogetherParty();
      await Promise.all(people.map((p) => inviteToParty(session.id, p.userId)));
      return session.id;
    },
    onSuccess: (sessionId) =>
      navigate({ to: "/train-together/waiting/$sessionId", params: { sessionId } }),
    onError: (err: Error) => toast("Couldn't create the party", { description: err.message }),
  });
}

export function FriendsPanel() {
  const [picked, setPicked] = useState<string[]>([]);
  const [viewing, setViewing] = useState<FriendPresence | null>(null);
  const startParty = useStartParty();
  const friendsQuery = useQuery({
    // Under the friends key, so accepting a request refreshes it too.
    queryKey: ["train-together-friends", "presence"],
    queryFn: listFriendsPresence,
    refetchInterval: 30_000,
  });
  const friends = friendsQuery.data ?? [];
  const onlineCount = friends.filter((f) => isOnline(f.lastSeenAt)).length;

  const toggle = (id: string) =>
    setPicked((prev) => {
      if (prev.includes(id)) return prev.filter((p) => p !== id);
      if (prev.length >= MAX_PICKS) {
        toast(`A party is up to 4 people, so pick at most ${MAX_PICKS} friends`);
        return prev;
      }
      return [...prev, id];
    });
  const pickedFriends = friends.filter((f) => picked.includes(f.userId));

  if (friendsQuery.isError) {
    return (
      <p className="text-sm text-muted-foreground font-body">
        Couldn't load your friends. Pull down or try again in a moment.
      </p>
    );
  }
  if (!friendsQuery.data) return null;

  return (
    <div data-ocid="train-together.friends_list">
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground">
          Friends
        </p>
        {friends.length > 0 && (
          <p className="text-xs font-body text-muted-foreground">
            {onlineCount} online
          </p>
        )}
      </div>
      {friends.length === 0 ? (
        <p className="text-sm text-muted-foreground font-body py-2">
          No friends yet. Add one by username below.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {friends.map((f) => {
            const online = isOnline(f.lastSeenAt);
            const isPicked = picked.includes(f.userId);
            return (
              <div
                key={f.userId}
                className={`flex items-center gap-3 rounded-2xl pl-3 pr-2 py-2 border transition-smooth ${
                  isPicked ? "bg-pulse/10 border-pulse/60" : "bg-card border-border/50"
                }`}
                data-ocid="train-together.friend_row"
              >
                <button
                  type="button"
                  onClick={() => setViewing(f)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px]"
                  aria-label={`See ${f.username}'s progress`}
                >
                  <Avatar name={f.username} online={online} />
                  <span className="min-w-0">
                    <span className="block font-display font-bold text-sm text-foreground truncate">
                      {f.username}
                    </span>
                    <span
                      className="block text-xs font-body"
                      style={{ color: online ? "oklch(var(--t78) 0.2 145)" : undefined }}
                    >
                      {lastSeenLabel(f.lastSeenAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggle(f.userId)}
                  aria-pressed={isPicked}
                  aria-label={isPicked ? `Don't train with ${f.username}` : `Train with ${f.username}`}
                  className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 transition-smooth ${
                    isPicked
                      ? "bg-pulse text-primary-foreground border-pulse"
                      : "border-border/60 text-muted-foreground"
                  }`}
                  data-ocid="train-together.friend_pick"
                >
                  {isPicked ? <Check className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {pickedFriends.length > 0 && (
        <Button
          variant="pulse"
          className="w-full h-12 mt-3 font-display font-black text-sm tracking-[0.08em] rounded-2xl uppercase"
          disabled={startParty.isPending}
          onClick={() => startParty.mutate(pickedFriends)}
          data-ocid="train-together.train_with_picked"
        >
          {startParty.isPending
            ? "Creating..."
            : `Train with ${pickedFriends.map((f) => f.username).join(", ")}`}
        </Button>
      )}

      <AnimatePresence>
        {viewing && (
          <FriendProfileSheet
            friend={viewing}
            onClose={() => setViewing(null)}
            onTrain={() => startParty.mutate([viewing])}
            starting={startParty.isPending}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl p-3 text-center bg-card border border-border/50">
      <p className="font-display font-black text-lg text-foreground leading-none">{value}</p>
      <p className="text-xs font-body text-muted-foreground uppercase tracking-wider mt-1">{label}</p>
    </div>
  );
}

/** Last 5 weeks, Monday-first, ending with this week. */
function lastFiveWeeks(now = new Date()): Date[] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 28);
  return Array.from({ length: 35 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

export function FriendProfileSheet({
  friend,
  onClose,
  onTrain,
  starting,
}: {
  friend: FriendPresence;
  onClose: () => void;
  /** Leave out to hide the "Train with" button. */
  onTrain?: () => void;
  starting?: boolean;
}) {
  const query = useQuery({
    queryKey: ["friend-profile", friend.userId],
    queryFn: () => getFriendProfile(friend.userId),
  });
  const p = query.data;
  const online = isOnline(p?.lastSeenAt ?? friend.lastSeenAt);
  const trained = new Set(p?.trainingDays ?? []);
  const achievements = ALL_ACHIEVEMENTS.filter((a) => p?.achievementIds.includes(a.id));
  const today = dayKey(Date.now());

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] backdrop-blur-[3px] flex items-end justify-center"
      style={{ background: "oklch(0.05 0.005 var(--neutral-hue) / 0.85)" }}
      onClick={onClose}
      data-ocid="train-together.friend_profile"
    >
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ ease: [0.16, 1, 0.3, 1], duration: 0.35 }}
        className="w-full max-w-[430px] rounded-t-3xl px-5 pt-5 pb-8 max-h-[88dvh] overflow-y-auto"
        style={{ background: "oklch(var(--background))", border: "1px solid oklch(var(--pulse) / 0.25)" }}
        onClick={(e) => e.stopPropagation()}
        // biome-ignore lint/a11y/useSemanticElements: animated bottom sheet, same pattern as the party panel
        role="dialog"
        aria-label={`${friend.username}'s progress`}
      >
        <div className="flex items-center gap-3 mb-5">
          <Avatar name={friend.username} online={online} />
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-black text-xl text-foreground truncate">{friend.username}</h2>
            <p className="text-xs font-body text-muted-foreground">
              {lastSeenLabel(p?.lastSeenAt ?? friend.lastSeenAt)}
              {p?.memberSince
                ? ` · member since ${new Date(p.memberSince).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-card border border-border/60 flex items-center justify-center text-muted-foreground"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {query.isError ? (
          <p className="text-sm text-muted-foreground font-body py-6 text-center">
            {(query.error as Error).message}
          </p>
        ) : !p ? (
          <p className="text-sm text-muted-foreground font-body py-6 text-center">Loading...</p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Workouts" value={String(p.workouts)} />
              <Stat label="Total reps" value={String(p.totalReps)} />
              <Stat label="Time held" value={formatHeld(p.holdSeconds)} />
              <Stat label="Calories" value={String(p.calories)} />
            </div>

            <div className="flex items-center gap-3 rounded-2xl px-4 py-3 bg-card border border-border/50">
              <Flame className="w-5 h-5 shrink-0" style={{ color: "oklch(var(--prestige))" }} />
              <p className="text-sm font-body text-foreground">
                <span className="font-display font-black">{p.currentStreak}</span>{" "}
                {p.currentStreak === 1 ? "week" : "weeks"} streak
                <span className="text-muted-foreground"> · best {p.longestStreak}</span>
              </p>
            </div>

            <div>
              <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2">
                Last 5 weeks
              </p>
              <div className="grid grid-cols-7 gap-1.5" aria-label={`${trained.size} days trained in the last 5 weeks`}>
                {lastFiveWeeks().map((d) => {
                  const k = dayKey(d.getTime());
                  return (
                    <span
                      key={k}
                      className="aspect-square rounded-md"
                      title={d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      style={{
                        background: trained.has(k)
                          ? "oklch(var(--pulse-fill))"
                          : k > today
                            ? "transparent"
                            : "oklch(var(--s20) 0.01 var(--neutral-hue))",
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2">
                Achievements · {achievements.length}
              </p>
              {achievements.length === 0 ? (
                <p className="text-sm text-muted-foreground font-body">None unlocked yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {achievements.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-display font-bold bg-card border border-border/50 text-foreground"
                      title={a.description}
                    >
                      <span aria-hidden="true">{CATEGORY_META[a.category]?.emoji ?? "🏆"}</span>
                      {a.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {p.recent.length > 0 && (
              <div>
                <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2">
                  Latest workouts
                </p>
                <div className="flex flex-col gap-2">
                  {p.recent.map((r) => (
                    <div
                      key={r.completedAt}
                      className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 bg-card border border-border/50"
                    >
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm text-foreground truncate">
                          {deckTitle(r.deckId)}
                        </p>
                        <p className="text-xs text-muted-foreground font-body">
                          {new Date(r.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          {r.holdSeconds > 0 ? ` · ${formatHeld(r.holdSeconds)} held` : ""}
                        </p>
                      </div>
                      <p className="font-display font-black text-sm text-pulse shrink-0">{r.totalReps} reps</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {onTrain && (
            <Button
              variant="pulse"
              className="w-full h-12 font-display font-black text-sm tracking-[0.08em] rounded-2xl uppercase flex items-center justify-center gap-2"
              disabled={starting}
              onClick={onTrain}
              data-ocid="train-together.friend_profile_train"
            >
              <Trophy className="w-4 h-4" />
              {starting ? "Creating..." : `Train with ${friend.username}`}
              <ChevronRight className="w-4 h-4" />
            </Button>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
