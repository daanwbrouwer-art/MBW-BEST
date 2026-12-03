// Remembers what the last few workouts of a deck dealt (on this device), so
// the next deal can favour exercises and rep ranges you haven't done lately.
// Only exercise names and a rep band are kept: nothing personal.

/** A card's rep band: 2–5 easy, 6–9 medium, 10–Queen hard. */
export type RepBand = "low" | "mid" | "high";

const KEY = "mbw_recent_deals";
/** How many past workouts of one deck count. */
const KEEP = 3;
/** Newest workout counts most. */
const WEIGHTS = [1, 0.6, 0.3];

export function rankBand(rank: string): RepBand {
  const r = rank === "Queen" ? 12 : Number(rank);
  return r <= 5 ? "low" : r <= 9 ? "mid" : "high";
}

interface DealtCard {
  rank: string;
  exerciseName: string;
  isAce?: boolean;
  isKing?: boolean;
  isJoker?: boolean;
}

/** "Exercise|rank" for every ordinary card a workout dealt. */
export function sessionKeys(cards: DealtCard[]): string[] {
  return cards
    .filter((c) => !c.isAce && !c.isKing && !c.isJoker && c.exerciseName)
    .map((c) => `${c.exerciseName}|${c.rank}`);
}

/** Newest first, capped at KEEP workouts. */
export function pushSession(history: string[][], keys: string[]): string[][] {
  return [keys, ...history].slice(0, KEEP);
}

/**
 * How recently each exercise ("Pike Push-up"), exercise at a card value
 * ("Pike Push-up|7") and exercise in a rep band ("Pike Push-up|mid") was
 * dealt, weighted toward the newest workout.
 * Higher = done more lately.
 */
export function recentWeights(history: string[][]): Record<string, number> {
  const w: Record<string, number> = {};
  history.slice(0, KEEP).forEach((keys, i) => {
    const weight = WEIGHTS[i] ?? 0;
    for (const key of keys) {
      const [name, rank] = key.split("|") as [string, string];
      const band = `${name}|${rankBand(rank)}`;
      w[name] = (w[name] ?? 0) + weight;
      w[key] = (w[key] ?? 0) + weight;
      w[band] = (w[band] ?? 0) + weight;
    }
  });
  return w;
}

type Store = Record<string, string[][]>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

/** Past deals of one deck ("UpperBody:Advanced:male"), newest first. */
export function loadDeckHistory(deckKey: string): string[][] {
  const list = readStore()[deckKey];
  return Array.isArray(list) ? list.filter(Array.isArray) : [];
}

export function recordDeal(deckKey: string, cards: DealtCard[]): void {
  try {
    const store = readStore();
    store[deckKey] = pushSession(loadDeckHistory(deckKey), sessionKeys(cards));
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage full or blocked: variety still works, just without memory.
  }
}
