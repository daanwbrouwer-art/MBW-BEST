interface CueCard {
  exercise: string;
  specialInstruction?: string;
  eachLeg?: boolean;
  eachSide?: boolean;
}

/** Tempo for slow exercises whose deck card has no cue of its own. */
function tempoCue(name: string): string | undefined {
  const n = name.toLowerCase();
  if (/pike push[- ]up slow/.test(n)) return "3-sec descent";
  if (
    /push-up negative|negative push|bench dip slow negative|negative bench dip/.test(
      n,
    )
  )
    return "5-sec descent";
  return undefined;
}

/** Built-in note for cards that share an illustration. */
function sharedPictureNote(name: string): string | undefined {
  const n = name.toLowerCase();
  if (n.includes("horizontal row")) return "Body parallel";
  if (n.includes("incline row")) return "Body at 45 deg";
  if (n.includes("elevated bench dip")) return "Feet also elevated";
  if (n.includes("incline push")) return "Hands on elevated surface";
  return undefined;
}

/** The card's full coaching cue, for the info panel. */
export function fullCue(card: CueCard): string | undefined {
  return (
    card.specialInstruction ||
    [tempoCue(card.exercise), sharedPictureNote(card.exercise)]
      .filter(Boolean)
      .join(". ") ||
    undefined
  );
}

const SIDES = /\b(each|per) (leg|side)/i;

/**
 * The one short line under the exercise name: only what the picture can't
 * show (seconds, counts, sides). Everything else is in the info panel.
 */
export function shortCue(card: CueCard): string | undefined {
  const cue = card.specialInstruction || tempoCue(card.exercise) || "";
  const short = cue.length <= 55 && (/\d/.test(cue) || SIDES.test(cue));
  const parts = short ? [cue] : [];
  if ((card.eachLeg || card.eachSide) && !(short && SIDES.test(cue)))
    parts.push(card.eachSide ? "each side" : "each leg");
  const line = parts.join(", ");
  return line ? line[0].toUpperCase() + line.slice(1) : undefined;
}
