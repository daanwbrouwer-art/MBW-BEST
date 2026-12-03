// Decides WHICH cards a workout deals, before the shuffle passes decide the
// order. Three rules, in this priority:
//   1. Suits (movement families) take turns, so each gets a fair share.
//   2. Inside a session, repeats of one exercise and of one rep range in a
//      suit are avoided, so each suit shows easy, medium and hard cards.
//   3. Across sessions, the exercise + rep range you did lately is avoided
//      (see sessionHistory.ts), so the next workout feels different.
// A little randomness breaks ties, so two sessions are never identical.
import { type RepBand, rankBand } from "./sessionHistory";

interface ComposableCard {
  suit: string;
  rank: string;
  exerciseName: string;
  isAce: boolean;
  isKing: boolean;
  isJoker: boolean;
  jokerComboList?: unknown;
}

export const isRegularCard = (c: ComposableCard) =>
  !c.isAce && !c.isKing && !c.isJoker && !c.jokerComboList && c.suit !== "Joker";

function shuffled<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Refills the ordinary-card slots of `window` (the cards the user will play)
 * from every ordinary card in `window` + `spare`. Aces, Kings and Jokers stay
 * in their slots. Returns the new window and what's left over as spare.
 */
export function composeSession<T extends ComposableCard>(
  window: T[],
  spare: T[],
  recent: Record<string, number> = {},
  rand: () => number = Math.random,
): { window: T[]; spare: T[] } {
  const slots = window.flatMap((c, i) => (isRegularCard(c) ? [i] : []));
  const pool = shuffled([...window, ...spare].filter(isRegularCard), rand);
  if (slots.length === 0 || pool.length === 0) return { window, spare };

  const suits = [...new Set(pool.map((c) => c.suit))];
  const suitUsed: Record<string, number> = Object.fromEntries(suits.map((s) => [s, 0]));
  const exCount: Record<string, number> = {};
  const bandCount: Record<string, number> = {};
  const picks: T[] = [];
  const used = new Set<T>();
  let queens = 0;
  for (let n = 0; n < slots.length; n++) {
    // Only suits that still have cards count toward the balance.
    const open = suits.filter((s) => pool.some((c) => c.suit === s && !used.has(c)));
    const minUsed = Math.min(...open.map((s) => suitUsed[s]!));
    let best: T | undefined;
    let bestScore = Infinity;
    for (const c of pool) {
      if (used.has(c)) continue;
      const band: RepBand = rankBand(c.rank);
      const score =
        2 * (suitUsed[c.suit]! - minUsed) + // rule 1: suits take turns
        3 * (exCount[c.exerciseName] ?? 0) + // rule 2: no exercise piling up
        1.5 * (bandCount[`${c.suit}|${band}`] ?? 0) + // rule 2: mix easy/medium/hard
        2 * (recent[`${c.exerciseName}|${band}`] ?? 0) + // rule 3: not the same as lately
        1.5 * (recent[`${c.exerciseName}|${c.rank}`] ?? 0) + // rule 3: not the same reps as lately
        0.7 * (recent[c.exerciseName] ?? 0) +
        // Queens are the rare challenge cards: never-played-lately must not
        // make them common (a test deal drew 3 Queens in 8 cards).
        (c.rank === "Queen" ? 1 + 3 * queens : 0) +
        rand() * 1.2; // tie-break, so no two sessions match
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) break;
    used.add(best);
    picks.push(best);
    if (best.rank === "Queen") queens += 1;
    suitUsed[best.suit]! += 1;
    exCount[best.exerciseName] = (exCount[best.exerciseName] ?? 0) + 1;
    const key = `${best.suit}|${rankBand(best.rank)}`;
    bandCount[key] = (bandCount[key] ?? 0) + 1;
  }

  // Quotas can't leave a slot empty, but fill any gap from the pool anyway.
  for (const c of pool) {
    if (picks.length >= slots.length) break;
    if (!used.has(c)) {
      used.add(c);
      picks.push(c);
    }
  }

  const newWindow = [...window];
  const order = shuffled(picks, rand);
  slots.forEach((slot, k) => {
    newWindow[slot] = order[k]!;
  });
  const leftover = [...pool.filter((c) => !used.has(c)), ...spare.filter((c) => !isRegularCard(c))];
  return { window: newWindow, spare: leftover };
}
