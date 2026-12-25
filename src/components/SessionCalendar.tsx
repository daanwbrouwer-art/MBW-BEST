// Profile > Past Sessions: a month calendar that marks training days, and
// the sessions of the tapped day (or the latest ones) with what was done.
import { type PastSession, dayKey } from "@/lib/pastSessions";
import { formatHeld } from "@/lib/utils";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const panel = {
  background: "oklch(var(--s16) 0.01 var(--neutral-hue))",
  border: "1px solid oklch(var(--b26) 0.01 var(--neutral-hue) / 0.5)",
};

/** Monday-first grid cells for a month: null = padding before day 1. */
export function monthCells(year: number, month: number): (number | null)[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
}

export function SessionCalendar({ sessions }: { sessions: PastSession[] }) {
  const now = new Date();
  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const byDay = useMemo(() => {
    const map = new Map<string, PastSession[]>();
    for (const s of sessions) {
      const k = dayKey(s.at);
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return map;
  }, [sessions]);

  const cells = monthCells(view.y, view.m);
  const keyOf = (d: number) => dayKey(new Date(view.y, view.m, d).getTime());
  const todayKey = dayKey(now.getTime());
  const monthLabel = new Date(view.y, view.m, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const daysTrained = cells.filter((d) => d && byDay.has(keyOf(d))).length;
  const shift = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
    setSelected(null);
  };
  const isFuture = view.y > now.getFullYear() || (view.y === now.getFullYear() && view.m >= now.getMonth());
  const list = selected ? (byDay.get(selected) ?? []) : sessions.slice(0, 10);

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl p-4" style={panel} data-ocid="profile.calendar">
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            onClick={() => shift(-1)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <p className="font-display font-bold text-sm text-foreground">{monthLabel}</p>
            <p className="text-xs text-muted-foreground font-body">
              {daysTrained} {daysTrained === 1 ? "day" : "days"} trained
            </p>
          </div>
          <button
            type="button"
            onClick={() => shift(1)}
            disabled={isFuture}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground disabled:opacity-30"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((w) => (
            <abbr key={w} title={w} className="text-xs font-display font-bold text-muted-foreground pb-1 no-underline">
              {w[0]}
            </abbr>
          ))}
          {cells.map((d, i) => {
            // biome-ignore lint/suspicious/noArrayIndexKey: empty cells before day 1 have nothing else to key on
            if (!d) return <span key={`pad-${i}`} />;
            const k = keyOf(d);
            const trained = byDay.has(k);
            const isSel = selected === k;
            return (
              <button
                key={k}
                type="button"
                disabled={!trained}
                onClick={() => setSelected(isSel ? null : k)}
                aria-pressed={isSel}
                aria-label={`${d} ${monthLabel}${trained ? `, ${byDay.get(k)!.length} workout` : ""}`}
                className="h-9 rounded-xl flex items-center justify-center text-sm font-display font-bold transition-smooth"
                style={{
                  background: isSel
                    ? "oklch(var(--primary-fill))"
                    : trained
                      ? "oklch(var(--primary-fill) / 0.18)"
                      : "transparent",
                  color: isSel
                    ? "oklch(var(--t10) 0.005 var(--neutral-hue))"
                    : trained
                      ? "oklch(var(--primary))"
                      : "oklch(var(--t55) 0.008 var(--neutral-hue))",
                  outline: k === todayKey ? "1px solid oklch(var(--primary) / 0.6)" : undefined,
                }}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs font-body text-muted-foreground px-1">
        {selected
          ? new Date(`${selected}T12:00:00`).toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })
          : "Latest workouts · tap a day to see what you did"}
      </p>

      <div className="rounded-2xl overflow-hidden" style={panel}>
        {list.map((s, i) => {
          const isOpen = open === s.id;
          return (
            <div
              key={s.id}
              style={{
                borderBottom:
                  i < list.length - 1 ? "1px solid oklch(var(--b22) 0.01 var(--neutral-hue) / 0.5)" : "none",
              }}
              data-ocid={`profile.history.item.${i + 1}`}
            >
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : s.id)}
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <p className="font-display font-bold text-sm text-foreground truncate">
                    {s.title}
                  </p>
                  <p className="text-xs text-muted-foreground font-body">
                    {new Date(s.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} ·{" "}
                    {s.cards} cards · {s.calories} kcal
                    {s.holdSeconds > 0 ? ` · ${formatHeld(s.holdSeconds)} held` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-display font-black text-base" style={{ color: "oklch(var(--primary))" }}>
                    {s.reps}
                  </span>
                  <span className="text-xs font-body uppercase tracking-wide text-muted-foreground">reps</span>
                  <ChevronDown
                    className="w-4 h-4 text-muted-foreground transition-transform"
                    style={{ transform: isOpen ? "rotate(180deg)" : undefined }}
                  />
                </div>
              </button>
              {isOpen && (
                <div className="px-5 pb-4 flex flex-col gap-1.5">
                  {s.durationSeconds > 0 && (
                    <p className="text-xs text-muted-foreground font-body">
                      Time: {formatHeld(s.durationSeconds)}
                    </p>
                  )}
                  {s.exercises.length === 0 ? (
                    <p className="text-xs text-muted-foreground font-body">No exercise details saved.</p>
                  ) : (
                    s.exercises.map(([name, reps]) => (
                      <div key={name} className="flex justify-between text-sm font-body">
                        <span className="text-foreground truncate">{name}</span>
                        {reps > 0 && <span className="text-muted-foreground tabular-nums">{reps} reps</span>}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
