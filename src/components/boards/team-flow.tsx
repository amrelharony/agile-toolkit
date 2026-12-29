import { notePaper } from "@/components/boards/board-art";
import { Tally } from "@/components/ink/tally";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * People on their way from the teams there were to the teams there will be: the
 * teams of before down the left, those of after down the right, and a line from
 * one to the other for the people who go there, twice as thick for twice as
 * many. Decorative: the page's own table or sentence says the same.
 */

/** One person: the place of their team before and after, or null for none. */
export interface FlowPerson {
  from: number | null;
  to: number | null;
}

export interface FlowLine {
  from: number | null;
  to: number | null;
  count: number;
  /** Where the line leaves and arrives, in per cent of the picture's height. */
  y1: number;
  y2: number;
}

/** How much of a team's own height its lines may leave from. */
const SPREAD = 0.56;

/**
 * The lines, one for each pair of teams people go between. Each side's rows are
 * equally tall; a team's lines share its middle in proportion to their people,
 * in the order of the teams they lead to, so they cross as little as they can.
 * Nobody's team (`null`) is the row after the last.
 */
export function flowLines(
  people: readonly FlowPerson[],
  before: number,
  after: number
): { lines: FlowLine[]; joining: number; leaving: number } {
  const pairs = new Map<string, { from: number | null; to: number | null; count: number }>();
  let joining = 0;
  let leaving = 0;
  for (const p of people) {
    if (p.from === null && p.to === null) continue;
    if (p.from === null) joining++;
    if (p.to === null) leaving++;
    const key = `${p.from}>${p.to}`;
    const pair = pairs.get(key);
    if (pair) pair.count++;
    else pairs.set(key, { from: p.from, to: p.to, count: 1 });
  }
  const rows = { from: before + (joining ? 1 : 0), to: after + (leaving ? 1 : 0) };
  const row = (side: "from" | "to", at: number | null) => at ?? (side === "from" ? before : after);
  const all = Array.from(pairs.values());
  const place = (side: "from" | "to") => {
    const other = side === "from" ? "to" : "from";
    const out = new Map<(typeof all)[number], number>();
    for (let i = 0; i < rows[side]; i++) {
      const own = all
        .filter((l) => row(side, l[side]) === i)
        .sort((a, b) => row(other, a[other]) - row(other, b[other]));
      const total = own.reduce((n, l) => n + l.count, 0);
      let before = 0;
      for (const l of own) {
        const share = (before + l.count / 2) / total - 0.5;
        out.set(l, ((i + 0.5 + share * SPREAD) / rows[side]) * 100);
        before += l.count;
      }
    }
    return out;
  };
  const [starts, ends] = [place("from"), place("to")];
  return {
    lines: all.map((l) => ({ ...l, y1: starts.get(l) ?? 0, y2: ends.get(l) ?? 0 })),
    joining,
    leaving,
  };
}

/** The widest line, in px: the most people there are on one. */
const WIDEST = 11;

/** A line's thickness in px: the same for each person, less when one line would be very thick. */
export const lineWidth = (count: number, most: number) =>
  Math.max(1.4, count * Math.min(2.6, WIDEST / Math.max(1, most)));

export interface FlowTeam {
  name: string;
  /** The team's paint: its box, and the people and lines that come from it. */
  tone?: InkTone;
}

/** Heads in one box: of a bigger team these, and in figures how many more. */
const HEADS = 14;

export function TeamFlow({
  before,
  after,
  people,
  outside,
  titles,
  className,
}: {
  before: readonly FlowTeam[];
  after: readonly FlowTeam[];
  people: readonly FlowPerson[];
  /** Names for the places of people with no team before, or none after. */
  outside: { before: string; after: string };
  /** What stands over each side. */
  titles?: { before: string; after: string };
  className?: string;
}) {
  const { lines, joining, leaving } = flowLines(people, before.length, after.length);
  if (lines.length === 0) return null;
  const most = Math.max(...lines.map((l) => l.count));
  const tones = before.map((t) => t.tone);

  /** The people of one row, by the team they come from. */
  const heads = (side: "from" | "to", at: number | null) => {
    const groups = new Map<number | null, number>();
    for (const p of people)
      if (p[side] === at && !(p.from === null && p.to === null))
        groups.set(p.from, (groups.get(p.from) ?? 0) + 1);
    return Array.from(groups).sort(([a], [b]) => (a ?? before.length) - (b ?? before.length));
  };

  const box = (side: "from" | "to", at: number | null, team: FlowTeam | null, key: string) => {
    const groups = heads(side, at);
    const count = groups.reduce((n, [, c]) => n + c, 0);
    // A team with nobody in it yet, or any more, is a place and no paper.
    const paper = team !== null && count > 0;
    let room = HEADS;
    return (
      <span key={key} className="flex min-w-0 items-center py-1">
        <span
          className={cn(
            "min-w-0 flex-1 px-2 py-1",
            paper ? "ink-note" : "rounded-md border-[1.5px] border-dashed border-sub"
          )}
          style={paper ? notePaper(team.tone) : undefined}
        >
          <span className="flex min-w-0 items-baseline justify-between gap-2">
            <span className={cn("min-w-0 truncate", paper ? "font-medium text-text" : "text-sub")}>
              {team?.name ?? outside[side === "from" ? "before" : "after"]}
            </span>
            <span className="shrink-0 font-data tabular-nums">{count}</span>
          </span>
          <span className="flex min-h-4 min-w-0 flex-wrap gap-0.5">
            {groups.map(([from, n]) => {
              const show = Math.min(room, n);
              room -= show;
              return show > 0 ? (
                <Tally
                  key={String(from)}
                  shape="head"
                  tone={from === null ? "paper" : (tones[from] ?? "paper")}
                  count={show}
                  itemClassName="h-4 w-4"
                />
              ) : null;
            })}
            {count > HEADS && <span className="font-data tabular-nums">+{count - HEADS}</span>}
          </span>
        </span>
      </span>
    );
  };

  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none min-w-0 text-xs text-sub @container", className)}
      data-team-flow={lines.length}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_2.75rem_minmax(0,1fr)] @lg:grid-cols-[minmax(0,1fr)_minmax(4rem,9rem)_minmax(0,1fr)]">
        {titles && (
          <>
            <span className="font-medium">{titles.before}</span>
            <span />
            <span className="font-medium">{titles.after}</span>
          </>
        )}
        <span className="grid min-w-0 auto-rows-fr">
          {before.map((t, i) => box("from", i, t, `b${i}`))}
          {joining > 0 && box("from", null, null, "joining")}
        </span>
        <span className="relative min-w-0">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-y-0 left-0.5 h-full w-[calc(100%-0.625rem)] overflow-visible"
            focusable="false"
          >
            {lines.map((l) => (
              <path
                key={`${l.from}>${l.to}`}
                className={`ink-rule ink-tone-${(l.from !== null && tones[l.from]) || "sub"}`}
                d={`M0 ${l.y1}C52 ${l.y1} 48 ${l.y2} 100 ${l.y2}`}
                strokeWidth={lineWidth(l.count, most)}
                style={{ strokeLinecap: "butt" }}
                vectorEffect="non-scaling-stroke"
                data-flow={l.count}
              />
            ))}
          </svg>
          {lines.map((l) => (
            <svg
              key={`${l.from}>${l.to}`}
              viewBox="0 0 10 12"
              className="absolute right-0 -translate-y-1/2"
              style={{
                top: `${l.y2}%`,
                height: lineWidth(l.count, most) + 7,
                width: Math.min(12, lineWidth(l.count, most) * 0.6 + 6),
              }}
              preserveAspectRatio="none"
              focusable="false"
            >
              <path
                className={`ink-fill-${(l.from !== null && tones[l.from]) || "sub"}`}
                d="M0.6 0.6L9.6 6L0.6 11.4Q2.4 6 0.6 0.6Z"
              />
            </svg>
          ))}
        </span>
        <span className="grid min-w-0 auto-rows-fr">
          {after.map((t, i) => box("to", i, t, `a${i}`))}
          {leaving > 0 && box("to", null, null, "leaving")}
        </span>
      </div>
    </div>
  );
}
