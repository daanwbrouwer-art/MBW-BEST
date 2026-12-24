import { beforeEach, describe, expect, it, vi } from "vitest";

const saved: unknown[] = [];
vi.mock("@/lib/remoteBackend", () => ({
  remoteBackend: {
    saveWorkoutHistory: async (e: unknown) => {
      saved.push(e);
      return { __kind__: "ok", ok: null };
    },
  },
}));

import type { WorkoutHistoryEntry } from "@/backend";
import { monthCells } from "@/components/SessionCalendar";
import { readSessions } from "@/lib/achievementSessionLog";
import type { CustomWorkoutStep } from "@/lib/customWorkoutBuilder";
import { noteCardOwner, recordPartyWorkout } from "@/lib/partyWorkoutRecord";
import { buildPastSessions, deckTitle } from "@/lib/pastSessions";
import { isOnline, lastSeenLabel } from "@/lib/presence";

const step = (name: string, value: number, iso = false): CustomWorkoutStep => ({
  key: name,
  name,
  isIsometric: iso,
  value,
  eachSide: false,
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("mbw_user", "a@b.c");
  saved.length = 0;
});

describe("recordPartyWorkout", () => {
  const steps = [step("Push-up", 10), step("Plank", 30, true), step("Squat", 8)];
  const params = {
    sessionId: "s1",
    steps,
    startedAt: Date.now() - 300_000,
    gender: "female" as const,
    body: {},
    isSubscriber: false,
  };

  it("counts only your own cards, once", () => {
    noteCardOwner("s1", 0, true);
    noteCardOwner("s1", 1, true);
    noteCardOwner("s1", 2, false);
    expect(recordPartyWorkout(params)).toBe(true);
    expect(recordPartyWorkout(params)).toBe(false);

    const [session] = readSessions(false);
    expect(session!.deckCategory).toBe("Train Together");
    expect(session!.totalReps).toBe(10);
    expect(session!.holdSeconds).toBe(30);
    expect(saved).toHaveLength(1);
    const entry = saved[0] as WorkoutHistoryEntry;
    expect(Number(entry.totalReps)).toBe(10);
    expect(entry.holdSeconds).toBe(30);
  });

  it("records nothing when none of the cards were yours", () => {
    noteCardOwner("s1", 0, false);
    expect(recordPartyWorkout(params)).toBe(false);
    expect(readSessions(false)).toHaveLength(0);
  });
});

describe("buildPastSessions", () => {
  const h = { id: "h1", completedAt: BigInt(2000), deckId: "UpperBody-Beginner", totalReps: BigInt(40),
    cardsCompleted: BigInt(10), caloriesBurned: BigInt(50), durationSeconds: BigInt(600),
    repsByExercise: [["Push-up", BigInt(40)]], holdSeconds: 20 } as unknown as WorkoutHistoryEntry;
  const local = (deckCategory: string, completedAt: number) =>
    ({ id: `l-${deckCategory}`, completedAt, deckCategory, deckDifficulty: "Beginner", totalReps: 5,
      cardsDrawn: 3, durationSeconds: 60, uniqueExerciseNames: ["Squat"] }) as never;

  it("accounts: saved history plus phone-only custom decks, newest first", () => {
    const list = buildPastSessions([h], [local("Custom", 3000), local("UpperBody", 2000), local("Train Together", 2500)], false);
    expect(list.map((s) => s.id)).toEqual(["l-Custom", "h1"]);
    expect(list[1]!.title).toBe("Upper Body · Beginner");
    expect(list[1]!.holdSeconds).toBe(20);
  });

  it("guests: everything on the phone", () => {
    expect(buildPastSessions([h], [local("Core", 1)], true).map((s) => s.id)).toEqual(["l-Core"]);
  });

  it("names party workouts", () => {
    expect(deckTitle("train-together")).toBe("Train Together");
  });
});

describe("presence", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  it("is online within 3 minutes", () => {
    expect(isOnline("2026-12-24T11:58:30Z", now)).toBe(true);
    expect(isOnline("2026-12-24T11:50:00Z", now)).toBe(false);
    expect(lastSeenLabel("2026-12-24T11:50:00Z", now)).toBe("10 min ago");
    expect(lastSeenLabel(null, now)).toBe("Offline");
  });
});

describe("monthCells", () => {
  it("starts on Monday", () => {
    // 1 December 2026 is a Tuesday: one empty cell first.
    const cells = monthCells(2026, 11);
    expect(cells[0]).toBeNull();
    expect(cells[1]).toBe(1);
    expect(cells.at(-1)).toBe(31);
  });
});
