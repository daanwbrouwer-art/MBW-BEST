import { ConfirmIcon, useConfirmed } from "@/components/ConfirmIcon";
import { Logo } from "@/components/Logo";
import { PartyUnavailable } from "@/components/PartyUnavailable";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EXERCISE_CATALOG } from "@/data/exerciseCatalog";
import { supabase } from "@/lib/supabaseClient";
import {
  type TrainTogetherCustomDeck,
  type TrainTogetherParticipant,
  type TrainTogetherPartySetup,
  getTrainTogetherSession,
  listSessionParticipants,
  setParticipantReady,
  startTrainTogetherSession,
  subscribeToSession,
  subscribeToSessionParticipants,
  updatePartySetup,
} from "@/lib/trainTogetherBackend";
import {
  MAX_CARD_COUNT,
  MIN_CARD_COUNT,
  STANDARD_CARD_COUNT,
  type TrainTogetherCategory,
  availablePoolSize,
} from "@/lib/trainTogetherDraw";
import { cn } from "@/lib/utils";
import { useCustomWorkoutStore } from "@/store/customWorkout";
import { DECK_CATEGORY_ICON, DECK_CATEGORY_LABEL } from "@/types/workout";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Check, Copy, Layers, Share2, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

const DECK_CHOICES: TrainTogetherCategory[] = [
  "UpperBody",
  "LowerBody",
  "FullBody",
  "Core",
];
const CARD_COUNT_PRESETS = [MIN_CARD_COUNT, STANDARD_CARD_COUNT] as const;

async function shareInviteCode(code: string): Promise<void> {
  const text = `Join me on MyBodyWeight, Train Together with code ${code}`;
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch {
      // Fall through to clipboard if the share sheet was dismissed/unsupported.
    }
  }
  try {
    await navigator.clipboard.writeText(code);
    toast("Invite code copied", { description: code });
  } catch {
    toast("Couldn't share", { description: code });
  }
}

// ─── Workout setup sheet (host only) ───────────────────────────────────────

function WorkoutSetupSheet({
  sessionId,
  initialCategory,
  initialCardCount,
  initialExcluded,
  initialCustomDeck,
  onClose,
  onSaved,
}: {
  sessionId: string;
  initialCategory: TrainTogetherCategory;
  initialCardCount: number;
  initialExcluded: string[];
  initialCustomDeck: TrainTogetherCustomDeck | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { decks: savedDecks } = useCustomWorkoutStore();

  const [deckMode, setDeckMode] = useState<"builtin" | "custom">(
    initialCustomDeck ? "custom" : "builtin",
  );
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(
    initialCustomDeck?.id ?? null,
  );

  const [category, setCategory] =
    useState<TrainTogetherCategory>(initialCategory);
  const [cardCount, setCardCount] = useState(initialCardCount);
  const [useCustomCount, setUseCustomCount] = useState(
    !CARD_COUNT_PRESETS.includes(
      initialCardCount as (typeof CARD_COUNT_PRESETS)[number],
    ),
  );
  const [excluded, setExcluded] = useState<Set<string>>(
    new Set(initialExcluded),
  );

  const pool = EXERCISE_CATALOG.filter(
    (ex) => category === "FullBody" || ex.categories.includes(category),
  );
  const poolSize = availablePoolSize(category, excluded);
  const isCoreEmpty = category === "Core" && pool.length === 0;
  const selectedDeck = savedDecks.find((d) => d.id === selectedDeckId);

  const saveMutation = useMutation({
    mutationFn: () => {
      const setup: TrainTogetherPartySetup =
        deckMode === "custom" && selectedDeck
          ? {
              deckCategory: category,
              cardCount,
              excludedExercises: Array.from(excluded),
              customDeck: {
                id: selectedDeck.id,
                name: selectedDeck.name,
                exercises: selectedDeck.exercises,
              },
            }
          : {
              deckCategory: category,
              cardCount,
              excludedExercises: Array.from(excluded),
              customDeck: null,
            };
      return updatePartySetup(sessionId, setup);
    },
    onSuccess: onSaved,
    onError: (err: Error) =>
      toast("Couldn't save workout setup", { description: err.message }),
  });

  const canSave =
    deckMode === "custom"
      ? !!selectedDeck && selectedDeck.exercises.length > 0
      : !isCoreEmpty && poolSize > 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] backdrop-blur-[3px] flex items-end justify-center"
      style={{ background: "oklch(0.05 0.005 var(--neutral-hue) / 0.85)" }}
      data-ocid="train-together.setup_sheet"
    >
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        transition={{ ease: [0.16, 1, 0.3, 1], duration: 0.35 }}
        className="w-full max-w-[430px] rounded-t-3xl px-5 pt-5 pb-8 max-h-[88dvh] overflow-y-auto"
        style={{
          background: "oklch(var(--background))",
          border: "1px solid oklch(var(--pulse) / 0.25)",
        }}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display font-black text-xl text-foreground">
            Workout setup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-card border border-border/60 flex items-center justify-center text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2">
          Deck
        </p>
        <div className="flex gap-2 mb-5">
          <button
            type="button"
            onClick={() => setDeckMode("builtin")}
            className={cn(
              "flex-1 h-10 rounded-xl text-xs font-display font-bold uppercase tracking-wide transition-smooth border",
              deckMode === "builtin"
                ? "bg-pulse text-primary-foreground border-pulse"
                : "bg-card text-muted-foreground border-border/50",
            )}
            data-ocid="train-together.deck_mode.builtin"
          >
            Built-in Decks
          </button>
          <button
            type="button"
            onClick={() => setDeckMode("custom")}
            className={cn(
              "flex-1 h-10 rounded-xl text-xs font-display font-bold uppercase tracking-wide transition-smooth border",
              deckMode === "custom"
                ? "bg-pulse text-primary-foreground border-pulse"
                : "bg-card text-muted-foreground border-border/50",
            )}
            data-ocid="train-together.deck_mode.custom"
          >
            My Custom Decks
          </button>
        </div>

        {deckMode === "custom" ? (
          <div className="mb-7">
            {savedDecks.length === 0 ? (
              <div
                className="rounded-2xl px-4 py-5 text-center"
                style={{
                  background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
                  border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.4)",
                }}
                data-ocid="train-together.custom_deck.empty"
              >
                <Layers className="w-6 h-6 mx-auto mb-2 text-muted-foreground/60" />
                <p className="text-sm text-foreground font-body mb-1">
                  No custom decks saved yet
                </p>
                <p className="text-xs text-muted-foreground font-body">
                  Build one from the Custom Workout Builder, then come back here
                  to use it.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {savedDecks.map((deck) => (
                  <button
                    key={deck.id}
                    type="button"
                    onClick={() => setSelectedDeckId(deck.id)}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 border text-left transition-smooth",
                      selectedDeckId === deck.id
                        ? "border-pulse bg-pulse/10"
                        : "border-border/50 bg-card",
                    )}
                    data-ocid={`train-together.custom_deck.${deck.id}`}
                  >
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm text-foreground truncate">
                        {deck.name}
                      </p>
                      <p className="text-xs text-muted-foreground font-body">
                        {deck.exercises.length}{" "}
                        {deck.exercises.length === 1 ? "exercise" : "exercises"}
                      </p>
                    </div>
                    {selectedDeckId === deck.id && (
                      <Check
                        className="w-4 h-4 text-pulse shrink-0"
                        strokeWidth={3}
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex gap-2 mb-5 flex-wrap">
              {DECK_CHOICES.map((cat) => {
                const disabled =
                  cat === "Core" &&
                  EXERCISE_CATALOG.filter((ex) => ex.categories.includes(cat))
                    .length === 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    disabled={disabled}
                    onClick={() => setCategory(cat)}
                    className={cn(
                      "shrink-0 px-3.5 h-9 rounded-full text-xs font-display font-bold uppercase tracking-wide transition-smooth border flex items-center gap-1.5",
                      disabled && "opacity-40",
                      category === cat
                        ? "bg-pulse text-primary-foreground border-pulse"
                        : "bg-card text-muted-foreground border-border/50",
                    )}
                    data-ocid={`train-together.deck.${cat}`}
                  >
                    <span>{DECK_CATEGORY_ICON[cat]}</span>
                    {DECK_CATEGORY_LABEL[cat]}
                    {disabled && " · Coming soon"}
                  </button>
                );
              })}
            </div>

            <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2">
              Card count
            </p>
            <div className="flex gap-2 mb-3">
              {CARD_COUNT_PRESETS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => {
                    setUseCustomCount(false);
                    setCardCount(count);
                  }}
                  className={cn(
                    "flex-1 h-11 rounded-xl text-sm font-display font-bold uppercase tracking-wide transition-smooth border",
                    !useCustomCount && cardCount === count
                      ? "bg-pulse text-primary-foreground border-pulse"
                      : "bg-card text-muted-foreground border-border/50",
                  )}
                  data-ocid={`train-together.card_count.${count}`}
                >
                  {count}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setUseCustomCount(true)}
                className={cn(
                  "flex-1 h-11 rounded-xl text-sm font-display font-bold uppercase tracking-wide transition-smooth border",
                  useCustomCount
                    ? "bg-pulse text-primary-foreground border-pulse"
                    : "bg-card text-muted-foreground border-border/50",
                )}
                data-ocid="train-together.card_count.custom"
              >
                Custom
              </button>
            </div>
            {useCustomCount && (
              <div className="flex items-center gap-3 mb-2">
                <input
                  type="range"
                  min={MIN_CARD_COUNT}
                  max={MAX_CARD_COUNT}
                  value={cardCount}
                  onChange={(e) => setCardCount(Number(e.target.value))}
                  className="flex-1"
                  data-ocid="train-together.card_count_slider"
                />
                <span className="font-display font-black text-lg text-pulse tabular-nums w-10 text-right">
                  {cardCount}
                </span>
              </div>
            )}
            {poolSize > 0 && poolSize < cardCount && (
              <p
                className="text-xs mb-3"
                style={{ color: "oklch(var(--prestige))" }}
              >
                Only {poolSize} exercises available with your exclusions, some
                will repeat to fill {cardCount} cards.
              </p>
            )}
            {isCoreEmpty && (
              <p
                className="text-xs mb-3"
                style={{ color: "oklch(var(--t75) 0.15 25)" }}
              >
                Core doesn't have any cards yet, pick another deck.
              </p>
            )}

            <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2 mt-2">
              Exclude exercises
            </p>
            <div className="flex flex-col gap-1.5 mb-7 max-h-[220px] overflow-y-auto">
              {pool.map((ex) => {
                const isExcluded = excluded.has(ex.name);
                return (
                  <button
                    key={ex.name}
                    type="button"
                    onClick={() =>
                      setExcluded((prev) => {
                        const next = new Set(prev);
                        if (next.has(ex.name)) next.delete(ex.name);
                        else next.add(ex.name);
                        return next;
                      })
                    }
                    className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 bg-card border border-border/40 text-left"
                    data-ocid={`train-together.exclude.${ex.name}`}
                  >
                    <span
                      className={cn(
                        "font-body text-sm truncate",
                        isExcluded
                          ? "text-muted-foreground line-through"
                          : "text-foreground",
                      )}
                    >
                      {ex.name}
                    </span>
                    <div
                      className={cn(
                        "w-5 h-5 rounded-md border flex items-center justify-center shrink-0",
                        isExcluded
                          ? "border-border/50"
                          : "border-pulse bg-pulse",
                      )}
                    >
                      {!isExcluded && (
                        <Check
                          className="w-3 h-3 text-primary-foreground"
                          strokeWidth={3}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <Button
          variant="pulse"
          className="w-full h-14 font-display font-black text-base tracking-[0.1em] rounded-2xl uppercase"
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending || !canSave}
          data-ocid="train-together.setup_save"
        >
          {saveMutation.isPending ? "Saving..." : "Save workout"}
        </Button>
      </motion.div>
    </motion.div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────

export default function TrainTogetherWaitingRoomPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sessionId } = useParams({ strict: false }) as {
    sessionId?: string;
  };
  const [showSetup, setShowSetup] = useState(false);

  const myIdQuery = useQuery({
    queryKey: ["train-together-my-id"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user?.id ?? null;
    },
  });
  const myId = myIdQuery.data;

  const sessionQuery = useQuery({
    queryKey: ["train-together-session", sessionId],
    queryFn: () => getTrainTogetherSession(sessionId as string),
    enabled: !!sessionId,
  });
  const session = sessionQuery.data;

  const participantsQuery = useQuery({
    queryKey: ["train-together-participants", sessionId],
    queryFn: () => listSessionParticipants(sessionId as string),
    enabled: !!sessionId,
  });
  const participants = participantsQuery.data ?? [];
  const accepted = participants.filter((p) => p.inviteStatus === "accepted");
  const pending = participants.filter((p) => p.inviteStatus === "pending");

  // biome-ignore lint/correctness/useExhaustiveDependencies: subscriptions keyed on sessionId only, not on query client identity
  useEffect(() => {
    if (!sessionId) return;
    const unsubSession = subscribeToSession(sessionId, (updated) => {
      queryClient.setQueryData(["train-together-session", sessionId], updated);
      if (updated.status === "active") {
        // replace: Back from the session must not land on a waiting room
        // that immediately forwards to the session again.
        navigate({
          to: "/train-together/session/$sessionId",
          params: { sessionId },
          replace: true,
        });
      }
    });
    const unsubParticipants = subscribeToSessionParticipants(sessionId, () => {
      queryClient.invalidateQueries({
        queryKey: ["train-together-participants", sessionId],
      });
    });
    return () => {
      unsubSession();
      unsubParticipants();
    };
  }, [sessionId, navigate]);

  const [copied, confirmCopied] = useConfirmed();
  const readyMutation = useMutation({
    mutationFn: (isReady: boolean) => {
      if (!sessionId) throw new Error("Not ready yet.");
      return setParticipantReady(sessionId, isReady);
    },
    // Show it at once; the refetch below corrects it if the server said no.
    onMutate: async (isReady) => {
      const queryKey = ["train-together-participants", sessionId];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<TrainTogetherParticipant[]>(queryKey, (list) =>
        list?.map((p) => (p.userId === myId ? { ...p, isReady } : p)),
      );
      return !isReady;
    },
    onError: (err: Error, _isReady, before) => {
      queryClient.setQueryData<TrainTogetherParticipant[]>(
        ["train-together-participants", sessionId],
        (list) =>
          list?.map((p) =>
            p.userId === myId ? { ...p, isReady: before ?? false } : p,
          ),
      );
      toast("Couldn't update ready state", { description: err.message });
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["train-together-participants", sessionId],
      }),
  });

  const startMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error("Session not loaded yet.");
      return startTrainTogetherSession(session);
    },
    onError: (err: Error) =>
      toast("Couldn't start session", { description: err.message }),
  });

  const me = accepted.find((p) => p.userId === myId);
  const isHost = !!session && session.hostId === myId;
  const canStart =
    isHost && accepted.length >= 2 && accepted.every((p) => p.isReady);

  // A party that already started (or finished, to show its results) belongs
  // on the session screen.
  useEffect(() => {
    if (
      (session?.status === "active" || session?.status === "completed") &&
      sessionId
    ) {
      navigate({
        to: "/train-together/session/$sessionId",
        params: { sessionId },
        replace: true,
      });
    }
  }, [session?.status, sessionId, navigate]);

  if (
    !sessionId ||
    // A failed background refetch keeps the last data: only a party we never
    // loaded counts as missing.
    (sessionQuery.isError && !session) ||
    (sessionQuery.isSuccess && session === null)
  ) {
    return <PartyUnavailable reason="missing" />;
  }
  if (session?.status === "cancelled") {
    return <PartyUnavailable reason="ended" />;
  }
  if (
    !session ||
    session.status !== "waiting" ||
    participantsQuery.isLoading
  ) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center max-w-[430px] mx-auto">
        <div className="w-8 h-8 rounded-full border-2 border-pulse border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col max-w-[430px] mx-auto relative">
      <div
        className="pointer-events-none fixed inset-0 max-w-[430px] mx-auto"
        style={{
          background:
            "radial-gradient(ellipse 80% 40% at 50% 0%, oklch(var(--a22) 0.04 var(--pulse-h) / 0.2) 0%, transparent 65%)",
        }}
      />

      <header className="relative flex items-center gap-3 px-5 pt-12 pb-4">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="w-10 h-10 rounded-xl bg-card border border-border/60 flex items-center justify-center text-muted-foreground hover:text-destructive transition-smooth shrink-0"
              data-ocid="train-together.waiting_leave"
              aria-label="Leave party"
            >
              <X className="w-4 h-4" />
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Leave this party?</AlertDialogTitle>
              <AlertDialogDescription>
                You can rejoin with the invite code if you change your mind.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Stay</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => navigate({ to: "/train-together" })}
              >
                Leave
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Logo size="sm" iconOnly className="opacity-70" />
      </header>

      <div className="relative px-5 flex-1 overflow-y-auto">
        <h1 className="font-display font-black text-2xl text-foreground mb-1">
          Waiting room
        </h1>
        <p className="text-sm text-muted-foreground font-body mb-5">
          {session.customDeck
            ? session.customDeck.name
            : `${DECK_CATEGORY_LABEL[session.deckCategory]} · ${session.cardCount} cards`}
        </p>

        <div
          className="rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 mb-4"
          style={{
            background: "oklch(var(--a17) 0.015 var(--pulse-h) / 0.2)",
            border: "1px solid oklch(var(--pulse) / 0.25)",
          }}
        >
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground font-body">
              Invite code
            </p>
            <p className="font-display font-black text-xl tracking-[0.2em] text-foreground">
              {session.inviteCode}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(session.inviteCode);
                  confirmCopied();
                } catch {
                  toast("Couldn't copy");
                }
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center"
              style={{
                background: "oklch(var(--pulse-fill) / 0.15)",
                color: "oklch(var(--pulse))",
              }}
              data-ocid="train-together.waiting_copy_code"
              aria-label={copied ? "Invite code copied" : "Copy invite code"}
            >
              <ConfirmIcon
                done={copied}
                icon={<Copy className="w-4 h-4" />}
              />
            </button>
            <button
              type="button"
              onClick={() => shareInviteCode(session.inviteCode)}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-muted/40 text-muted-foreground"
              data-ocid="train-together.waiting_share_code"
              aria-label="Share invite code"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isHost && (
          <button
            type="button"
            onClick={() => setShowSetup(true)}
            className="w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 border border-dashed border-border/60 text-left mb-6"
            data-ocid="train-together.open_setup"
          >
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-foreground">
                {session.customDeck ? (
                  `${session.customDeck.name} · ${session.customDeck.exercises.length} exercises`
                ) : (
                  <>
                    {DECK_CATEGORY_LABEL[session.deckCategory]} ·{" "}
                    {session.cardCount} cards
                    {session.excludedExercises.length > 0 &&
                      ` · ${session.excludedExercises.length} excluded`}
                  </>
                )}
              </p>
              <p className="text-xs text-muted-foreground font-body">
                Tap to change the workout
              </p>
            </div>
          </button>
        )}

        <p className="text-xs font-display font-bold uppercase tracking-widest text-muted-foreground mb-2">
          Party
        </p>
        <div className="flex flex-col gap-2 mb-4">
          {accepted.map((p) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 bg-card border border-border/50"
              data-ocid="train-together.waiting_participant"
            >
              <span className="font-body text-sm text-foreground truncate">
                {p.username}
                {p.userId === session.hostId && (
                  <span className="text-muted-foreground"> · Host</span>
                )}
              </span>
              <span
                className="flex items-center gap-1.5 text-xs font-display font-bold uppercase tracking-wider shrink-0"
                style={{
                  color: p.isReady
                    ? "oklch(var(--pulse))"
                    : "oklch(var(--t60) 0.02 var(--neutral-hue))",
                }}
              >
                <ConfirmIcon done={p.isReady} />
                {p.isReady ? "Ready" : "Not ready"}
              </span>
            </motion.div>
          ))}
          {pending.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 bg-card/50 border border-border/30"
              data-ocid="train-together.waiting_pending_participant"
            >
              <span className="font-body text-sm text-muted-foreground truncate">
                {p.username}
              </span>
              <span className="text-xs font-display font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                Invited
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="relative mt-auto px-5 pb-8 pt-2 flex flex-col gap-2">
        <Button
          className="w-full h-14 font-display font-black text-base tracking-[0.1em] rounded-2xl uppercase"
          variant={me?.isReady ? "outline" : "default"}
          onClick={() => {
            if (!readyMutation.isPending) readyMutation.mutate(!me?.isReady);
          }}
          disabled={!me}
          data-ocid="train-together.waiting_ready_toggle"
        >
          {me?.isReady ? "I'm not ready" : "I'm ready"}
        </Button>

        {isHost && (
          <Button
            className="w-full h-12 rounded-2xl font-display font-bold text-sm tracking-[0.1em] uppercase"
            variant="outline"
            disabled={
              !canStart || readyMutation.isPending || startMutation.isPending
            }
            onClick={() => startMutation.mutate()}
            data-ocid="train-together.waiting_start"
          >
            {startMutation.isPending
              ? "Starting..."
              : accepted.length < 2
                ? "Waiting for the party..."
                : !canStart
                  ? "Waiting for everyone to be ready"
                  : "Start training"}
          </Button>
        )}
      </div>

      {showSetup && (
        <WorkoutSetupSheet
          sessionId={session.id}
          initialCategory={session.deckCategory}
          initialCardCount={session.cardCount}
          initialExcluded={session.excludedExercises}
          initialCustomDeck={session.customDeck}
          onClose={() => setShowSetup(false)}
          onSaved={() => {
            setShowSetup(false);
            queryClient.invalidateQueries({
              queryKey: ["train-together-session", sessionId],
            });
          }}
        />
      )}
    </div>
  );
}
