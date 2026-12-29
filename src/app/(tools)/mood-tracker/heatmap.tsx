"use client";

import { useState } from "react";
import { Table2 } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MoodEntry, TeamMember } from "@/lib/stores/workspace-types";
import { MOOD_LABELS, checkInFor, isMoodScore } from "@/lib/team/mood";
import { CoatFace, LineFace } from "./coat-face";
import { FACES, faceOf } from "./faces";
import { shortDay } from "./verdict";

/** Whether a week starts on this day (YYYY-MM-DD), a Monday. */
export function startsWeek(day: string): boolean {
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
}

const NOTE_LINES = "h-px bg-sub";

/** What a cell without a face holds: a dot for no check-in, two written lines for a note alone. */
function NoFace({ noteOnly }: { noteOnly: boolean }) {
  return noteOnly ? (
    <span aria-hidden="true" className="flex w-3.5 flex-col gap-[3px]">
      <span className={cn(NOTE_LINES, "w-full")} />
      <span className={cn(NOTE_LINES, "w-full")} />
      <span className={cn(NOTE_LINES, "w-2/3")} />
    </span>
  ) : (
    <span aria-hidden="true" className="h-1 w-1 rounded-full bg-sub" />
  );
}

/** The faces and marks in the cells, named as the cells' own buttons name them. */
function CellKey({ noteOnly }: { noteOnly: boolean }) {
  const item = "flex items-center gap-1.5";
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-sub">
      {FACES.map((f) => (
        <span key={f.score} className={item}>
          <CoatFace score={f.score} />
          {f.label}
        </span>
      ))}
      <span className={item}>
        <NoFace noteOnly={false} />
        No check-in
      </span>
      {noteOnly && (
        <span className={item}>
          <NoFace noteOnly />
          Note only
        </span>
      )}
    </div>
  );
}

/**
 * Who checked in how, per day (named mode only): each cell is a button
 * that opens that person's day in the check-in card, so a missed day is
 * one click to fill in. The cell's colour and the face in it say the mood, and
 * a rule parts the weeks. "View as table" gives the same as text. Scrolls
 * sideways inside its own box on a phone.
 */
export function MoodHeatmap({
  members,
  entries,
  days,
  readOnly,
  onPick,
}: {
  members: readonly TeamMember[];
  entries: readonly MoodEntry[];
  days: readonly string[];
  readOnly: boolean;
  onPick: (memberId: string, day: string) => void;
}) {
  const [asTable, setAsTable] = useState(false);
  const label = (e: MoodEntry | undefined) =>
    !e
      ? "no check-in"
      : e.isPlaceholder || !isMoodScore(e.score)
        ? "note only"
        : MOOD_LABELS[e.score];
  const rows = members.map((m) => ({
    m,
    cells: days.map((d) => ({ d, e: checkInFor(entries, m.id, d) })),
  }));
  const anyNoteOnly = rows.some((r) => r.cells.some(({ e }) => label(e) === "note only"));
  return (
    <div className="space-y-3 [print-color-adjust:exact]">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="gap-1.5"
        aria-expanded={asTable}
        onClick={() => setAsTable((t) => !t)}
      >
        <Table2 className="h-4 w-4" aria-hidden="true" />
        {asTable ? "Hide the table" : "View as table"}
      </Button>
      {/* relative: a containing block, so sr-only text can't widen the page. */}
      <div className="relative overflow-x-auto">
        {asTable ? (
          <table className="text-xs">
            <caption className="sr-only">Check-ins per person and day</caption>
            <thead>
              <tr>
                <th scope="col" className="py-1 pr-3 text-left font-medium text-sub">
                  Person
                </th>
                {days.map((d) => (
                  <th
                    key={d}
                    scope="col"
                    className="whitespace-nowrap px-1 py-1 font-medium text-sub"
                  >
                    {shortDay(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ m, cells }) => (
                <tr key={m.id} className="border-t border-border">
                  <th scope="row" className="py-1 pr-3 text-left font-normal text-text">
                    {/* A long name wraps: on one line it pushed every day off the screen. */}
                    <span className="block w-max max-w-[8.5rem] [overflow-wrap:anywhere] sm:max-w-[18rem]">
                      {m.name}
                    </span>
                  </th>
                  {cells.map(({ d, e }) => (
                    <td key={d} className="px-1 py-1 text-center text-sub">
                      {label(e).replace("no check-in", "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div
            className="relative grid gap-x-1.5 gap-y-1"
            style={{ gridTemplateColumns: `minmax(5rem, 10rem) repeat(${days.length}, 2rem)` }}
          >
            {days.map(
              (d, i) =>
                i > 0 &&
                startsWeek(d) && (
                  <span
                    key={d}
                    aria-hidden="true"
                    data-week={d}
                    className="absolute inset-y-0 -left-1 w-0.5 rounded-full bg-border"
                    style={{ gridColumnStart: i + 2 }}
                  />
                )
            )}
            <div />
            {days.map((d) => (
              <div key={d} className="text-center font-data text-xs text-sub" aria-hidden="true">
                {d.slice(8)}
              </div>
            ))}
            {rows.map(({ m, cells }) => (
              <div key={m.id} className="contents">
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-text">
                  {/* A phone's column has room for the name alone. */}
                  <span className="hidden shrink-0 sm:inline-flex">
                    <PersonBadge name={m.name} className="h-7 w-7 text-xs" />
                  </span>
                  <span className="min-w-0 truncate py-1">{m.name}</span>
                </div>
                {cells.map(({ d, e }) => {
                  const face = e && !e.isPlaceholder ? faceOf(e.score) : undefined;
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={readOnly}
                      onClick={() => onPick(m.id, d)}
                      aria-label={`${m.name}, ${shortDay(d)}: ${label(e)}`}
                      data-mood={face?.score ?? (e ? "note-only" : "none")}
                      className={cn(
                        "flex h-8 items-center justify-center rounded border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                        face ? cn(face.bg, face.text, "border-border") : "border-border",
                        e?.isPlaceholder && "border-dashed"
                      )}
                    >
                      {face ? (
                        <LineFace score={face.score} className="h-6 w-6" />
                      ) : (
                        <NoFace noteOnly={e !== undefined} />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
      {!asTable && <CellKey noteOnly={anyNoteOnly} />}
    </div>
  );
}
