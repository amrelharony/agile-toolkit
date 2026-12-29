import { InkArt } from "@/components/ink/ink-art";
import { MiniDial } from "@/components/ink/mini-dial";
import {
  ASKED,
  BEETLE,
  MAGNIFIER,
  MAP_ALL,
  MAP_LITTLE,
  MAP_MOST,
  MAP_SOME,
  NOTE_SLIP,
  SPANNER,
  SPROUT,
} from "@/lib/ink/drawings/options/test-sessions";
import type { InkDrawing } from "@/lib/ink/types";
import type {
  TestNoteKind,
  TestSession,
  TestSessionCoverage,
  TestSessionNote,
} from "@/lib/stores/workspace-types";
import { minutesIn, type SessionSplit } from "@/lib/test-sessions/model";

export const KIND_ART: Record<TestNoteKind, InkDrawing> = {
  note: NOTE_SLIP,
  bug: BEETLE,
  question: ASKED,
  idea: SPROUT,
};

export const COVERAGE_ART: Record<TestSessionCoverage, InkDrawing> = {
  all: MAP_ALL,
  most: MAP_MOST,
  some: MAP_SOME,
  little: MAP_LITTLE,
};

/* ── The clock's face ────────────────────────────────────────────────── */

/** The ring round the dial, in the dial's own units. */
const RING = 26.4;
/** Beads nearer than this many degrees would run together: those notes share one. */
const BEAD_ROOM = 14;

export interface RimBead {
  /** Clockwise from the top. */
  deg: number;
  bug: boolean;
}

/**
 * A bead on the ring round the clock for each note, where the edge of the time
 * left stood at the minute the note says. Notes close together share a bead, and
 * it is a bug's (bigger, and red) when one of them is.
 */
export function rimBeads(session: Pick<TestSession, "startedAt" | "minutes" | "notes">): RimBead[] {
  const at = session.notes
    .flatMap((n) => {
      const min = minutesIn(n, session);
      return min === null
        ? []
        : [
            {
              deg: Math.round(3600 * (1 - Math.min(1, min / session.minutes))) / 10,
              bug: n.kind === "bug",
            },
          ];
    })
    .sort((a, b) => b.deg - a.deg);
  const beads: RimBead[] = [];
  for (const p of at) {
    const last = beads[beads.length - 1];
    if (last && last.deg - p.deg < BEAD_ROOM) last.bug ||= p.bug;
    else beads.push({ ...p });
  }
  return beads;
}

/** The running session's dial with its notes on a ring round it. Decorative. */
export function NotedDial({
  session,
  left,
  over,
  paused,
}: {
  session: TestSession;
  left: number;
  over: boolean;
  paused: boolean;
}) {
  return (
    <span className="relative block h-[4.5rem] w-[4.5rem] shrink-0" aria-hidden="true">
      {/* The dial's own 40 × 42 units inside the ring's 60 × 60, both round (20, 24). */}
      <MiniDial
        left={left}
        over={over}
        paused={paused}
        className="absolute left-[16.67%] top-[10%] h-[70%] w-[66.67%]"
      />
      <svg
        viewBox="-10 -6 60 60"
        className="pointer-events-none absolute inset-0 h-full w-full"
        focusable="false"
        data-ring=""
      >
        {/* Wide enough to clear the crown and the button. */}
        <circle cx={20} cy={24} r={RING} fill="none" className="stroke-sub" strokeWidth={1.2} />
        {rimBeads(session).map(({ deg, bug }) => (
          <circle
            key={deg}
            cx={20}
            cy={24 - RING}
            r={bug ? 3.2 : 2.3}
            transform={`rotate(${deg} 20 24)`}
            fill={bug ? "var(--danger)" : "var(--text)"}
            data-bead={bug ? "bug" : "note"}
          />
        ))}
      </svg>
    </span>
  );
}

/** A planned length as clocks: a full one for each hour, and a slice for the rest. */
export function HourDials({ minutes }: { minutes: number }) {
  if (!(minutes > 0)) return null;
  return (
    <span className="flex shrink-0" aria-hidden="true" data-hours="">
      {Array.from({ length: Math.ceil(minutes / 60) }, (_, i) => (
        <MiniDial
          key={i}
          left={Math.min(1, (minutes - i * 60) / 60)}
          color="var(--accent)"
          className="h-6 w-6"
        />
      ))}
    </span>
  );
}

/* ── Notes ───────────────────────────────────────────────────────────── */

/**
 * What kind of note it is, drawn, and the thread on to the next one. It stands at
 * the left of a list item that is `relative` and leaves it room (pl-10). Not on
 * paper: drawings aren't printed, and a thread alone says nothing.
 */
export function NoteKnot({ note, last }: { note: Pick<TestSessionNote, "kind">; last: boolean }) {
  return (
    <span
      className="pointer-events-none absolute inset-y-0 left-0 w-7 print:hidden"
      aria-hidden="true"
    >
      <InkArt drawing={KIND_ART[note.kind]} still rich className="h-7 w-7" />
      {!last && (
        <span className="absolute -bottom-3 left-[13px] top-[30px] rounded-full border-l-2 border-sub" />
      )}
    </span>
  );
}

/* ── Where the time went ─────────────────────────────────────────────── */

const SPLIT_PARTS = [
  {
    key: "testing",
    art: MAGNIFIER,
    paint: "bg-[color-mix(in_srgb,var(--pigment-accent2)_45%,var(--card))]",
  },
  {
    key: "bugs",
    art: BEETLE,
    paint: "bg-[color-mix(in_srgb,var(--pigment-danger)_45%,var(--card))]",
  },
  {
    key: "setup",
    art: SPANNER,
    paint: "bg-[color-mix(in_srgb,var(--pigment-accent3)_45%,var(--card))]",
  },
] as const;

/**
 * The session's time as one strip, cut where testing, bugs and setup met. Each
 * part shows its drawing and its number as far as it has room for them: the
 * sentence over it names all three. It is the numbers drawn, so it prints.
 */
export function SplitStrip({ split }: { split: SessionSplit }) {
  const total = split.testing + split.bugs + split.setup;
  if (!(total > 0)) return null;
  const parts = SPLIT_PARTS.map((p) => ({ ...p, share: (split[p.key] / total) * 100 })).filter(
    (p) => p.share > 0
  );
  return (
    <div
      className="flex h-9 max-w-md overflow-hidden rounded-md border-2 border-text [print-color-adjust:exact]"
      aria-hidden="true"
      data-split=""
    >
      {parts.map((p, i) => (
        <span
          key={p.key}
          className={`@container block min-w-0 ${p.paint}${i > 0 ? " border-l-2 border-text" : ""}`}
          style={{ width: `${p.share}%` }}
        >
          <span className="flex h-full items-center justify-center gap-1 overflow-hidden text-xs font-semibold text-text">
            <InkArt
              drawing={p.art}
              still
              prints
              className="hidden h-6 w-6 shrink-0 @[1.75rem]:block"
            />
            <span className="hidden @[4rem]:inline">{split[p.key]}%</span>
          </span>
        </span>
      ))}
    </div>
  );
}
