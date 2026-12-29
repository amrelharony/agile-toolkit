import { InkArt } from "@/components/ink/ink-art";
import { InkTick } from "@/components/ink/ink-tick";
import { Meter } from "@/components/ink/meter";
import { MiniDial } from "@/components/ink/mini-dial";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "@/lib/ink/types";
import type { PracticeAnswer, PracticeState } from "@/lib/quiz/practice";
import { cn } from "@/lib/utils";

/** How one question of a practice stands. */
export type QuestionMark = "right" | "partly" | "missed" | "poll" | "now" | "open" | "asked";

export interface MarkedQuestion {
  id: string;
  mark: QuestionMark;
  /** How much of it was right, 0 to 1. A poll has nothing to be right about. */
  fraction: number;
}

/** Every question of a game in the order it is played, and how each one stands. */
export function questionMarks(s: PracticeState): MarkedQuestion[] {
  const answers = new Map(s.answers.map((a) => [a.id, a]));
  return s.game.questions.map((q, i) => {
    const a = answers.get(q.id);
    const mark: QuestionMark = !a
      ? s.phase === "question" && i === s.index
        ? "now"
        : "open"
      : q.kind === "poll"
        ? "poll"
        : a.right
          ? "right"
          : a.fraction > 0
            ? "partly"
            : "missed";
    return { id: q.id, mark, fraction: a && q.kind !== "poll" ? a.fraction : 0 };
  });
}

/** A live room's game so far: which question it is at, and nothing about anyone's answers. */
export function roomMarks({ n, of }: { n: number; of: number }): MarkedQuestion[] {
  return Array.from({ length: Math.max(0, of) }, (_, i) => ({
    id: String(i),
    mark: i + 1 < n ? "asked" : i + 1 === n ? "now" : "open",
    fraction: 0,
  }));
}

const n1 = (v: number) => Math.round(v * 100) / 100;

/** A slice of a dial from `from` to `to`, both shares of a whole turn, starting at the top. */
export function slicePath(cx: number, cy: number, r: number, from: number, to: number): string {
  const share = Math.min(1, to - from);
  if (share <= 0 || r <= 0) return "";
  if (share > 0.9999) return disc(cx, cy, r);
  const at = (t: number) => {
    const a = t * Math.PI * 2 - Math.PI / 2;
    return `${n1(cx + Math.cos(a) * r)} ${n1(cy + Math.sin(a) * r)}`;
  };
  return `M${cx} ${cy}L${at(from)}A${r} ${r} 0 ${share > 0.5 ? 1 : 0} 1 ${at(from + share)}Z`;
}

/** The share that was right. It is the data, so it stays in high contrast, where paint goes. */
const RIGHT = { fill: "var(--pigment-success)", opacity: 0.6 };

const TOOL = { fill: "var(--tool-pigment, var(--pigment-accent))" };

const RIM = nib(ring(12, 12, 8.6, 8.6, -2.2, 0.35), 1.9, 3);
const NOW_RIM = nib(ring(12, 12, 9.4, 9.2, -1.9, 0.6), 2.9, 5);
const DASH = nib("M8.4 12.3Q12 11.6 15.6 12", 2.2, 4);
const PIP_TICK = nib("M6.8 12.4Q9 14 10.6 16.6Q14 9 21.4 4.6", 3, 5);

/** One question of the row: ticked, part filled, dashed through, or still to come. */
export function QuestionPip({
  mark,
  fraction,
  className,
}: Omit<MarkedQuestion, "id"> & { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-5 w-5 shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-pip={mark}
    >
      {mark === "open" ? (
        <circle
          className="ink-rule ink-tone-sub"
          cx={12}
          cy={12}
          r={8}
          strokeWidth={1.5}
          strokeDasharray="2.4 2.8"
        />
      ) : (
        <>
          <path className="ink-paint ink-fill-paper" d={disc(12, 12, 8.6)} />
          <path d={slicePath(12, 12, 8.4, 0, fraction)} style={RIGHT} />
          {mark === "asked" && <path className="ink-paint" d={disc(12, 12, 8.4)} style={TOOL} />}
          <path className="ink-fill-ink" d={mark === "now" ? NOW_RIM : RIM} />
          {mark === "right" && <path className="ink-fill-ink" d={PIP_TICK} />}
          {mark === "missed" && <path className="ink-fill-ink" d={DASH} />}
          {(mark === "now" || mark === "poll" || mark === "asked") && (
            <circle className="ink-fill-ink" cx={12} cy={12} r={mark === "now" ? 3.4 : 2.2} />
          )}
        </>
      )}
    </svg>
  );
}

/** More questions than this are a tube filling up: the row would run to a second line. */
const TRAIL_MAX = 20;

/**
 * The whole game as a row of marks, one per question: what was right, what was
 * missed, where the player is and how many are still to come. Decorative: the
 * count and the feedback say it in words.
 */
export function AnswerTrail({
  marks,
  size = "md",
}: {
  marks: readonly MarkedQuestion[];
  /** "lg" on a shared screen. */
  size?: "md" | "lg";
}) {
  if (marks.length < 2) return null;
  const done = marks.filter((m) => m.mark !== "open" && m.mark !== "now").length;
  if (marks.length > TRAIL_MAX) {
    return <Meter small value={done} max={marks.length} className="max-w-md py-[5px]" />;
  }
  return (
    <div
      className="pointer-events-none flex flex-wrap gap-1"
      aria-hidden="true"
      data-trail={marks.map((m) => m.mark).join(" ")}
    >
      {marks.map((m) => (
        <QuestionPip
          key={m.id}
          mark={m.mark}
          fraction={m.fraction}
          className={size === "lg" ? "h-7 w-7" : undefined}
        />
      ))}
    </div>
  );
}

/** More slices than this can't be told apart, so their lines are left out. */
const SLICES_MAX = 24;
const WHEEL_RIM = nib(ring(50, 50, 44, 43.6, -2.3, 0.22), 3.2, 6);
const HUB = nib(ring(50, 50, 6.4, 6.4, -1.2, 0.4), 2.2, 3);

/**
 * The score as a wheel with a slice for every question that counts, in the
 * order they were played from the top round: a right one is painted whole, a
 * partly right one from the hub out until that share of its slice is covered.
 * Decorative: the score is written beside it.
 */
export function AnswerWheel({
  marks,
  className,
}: {
  marks: readonly MarkedQuestion[];
  className?: string;
}) {
  const counted = marks.filter(
    (m) => m.mark === "right" || m.mark === "partly" || m.mark === "missed"
  );
  const of = counted.length;
  if (of === 0) return null;
  // Neighbours that are as right as each other are one piece: no seams in a full wheel.
  const pieces: { from: number; to: number; fraction: number }[] = [];
  counted.forEach((m, i) => {
    const last = pieces[pieces.length - 1];
    if (last && last.fraction === m.fraction) last.to = i + 1;
    else pieces.push({ from: i, to: i + 1, fraction: m.fraction });
  });
  return (
    <svg
      viewBox="0 0 100 100"
      className={cn("pointer-events-none h-24 w-24 shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-wheel={`${counted.filter((m) => m.mark === "right").length}/${of}`}
    >
      <circle className="ink-paint ink-fill-paper" cx={50} cy={50} r={44} />
      {pieces.map((p) => (
        <path
          key={p.from}
          d={slicePath(50, 50, n1(43 * Math.sqrt(p.fraction)), p.from / of, p.to / of)}
          style={RIGHT}
        />
      ))}
      {of > 1 && of <= SLICES_MAX && (
        <path
          className="ink-rule ink-tone-ink"
          strokeWidth={1.8}
          d={counted
            .map((_, i) => {
              const a = (i / of) * Math.PI * 2 - Math.PI / 2;
              return `M50 50L${n1(50 + Math.cos(a) * 43.6)} ${n1(50 + Math.sin(a) * 43.6)}`;
            })
            .join("")}
        />
      )}
      <circle className="ink-paint ink-fill-paper" cx={50} cy={50} r={6.4} />
      <path className="ink-fill-ink" d={HUB} />
      <path className="ink-fill-ink" d={WHEEL_RIM} />
    </svg>
  );
}

/** "Not quite": a line crossed out, and the right one being written under it. */
const CORRECTED: InkDrawing = {
  name: "corrected",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M5 7L33 5L35 41L7 43Z", fill: "paper" },
    { d: "M11 15.5Q19 13 28 14.4", tone: "sub", w: 3 },
    { d: "M9 18.6Q20 16 30.4 10.8", w: 2.4 },
    { d: "M11.4 28Q15 25.6 18 27.8Q20.4 29.4 23 27.4", tone: "success", w: 3 },
    { d: "M23.4 28.6L25.6 21.8L39.4 8L44.6 13.2L30.6 27Z", fill: "warning" },
    { d: "M36 11.4L41.2 16.6M25.6 21.8L30.6 27", w: 1.8 },
  ],
};

/** A poll's slip, going into the box with the others. */
const SLIP_IN: InkDrawing = {
  name: "slip-in",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M15 5L32.6 4L34 27L16.4 28Z", fill: "paper" },
    { d: "M20 11.4L28.4 11M20.4 16.6L26 16.2", tone: "sub", w: 1.8 },
    { d: "M6 25.6L42 24.8L41 43L7.4 43.4Z", fill: "accent2" },
    { d: "M13.6 30L35 29.6", w: 3.2 },
  ],
};

const FACE_RIM = nib(ring(24, 25, 18, 17.6, -2.2, 0.3), 2.8, 4);
const MARK_BOX = "h-11 w-11 shrink-0";

/**
 * What the feedback says, drawn beside it: ticked, right by the share painted,
 * corrected with a pencil, a clock run out, or a slip in the box for a poll.
 */
export function FeedbackMark({ answer, poll }: { answer: PracticeAnswer; poll: boolean }) {
  if (answer.timedOut) return <MiniDial left={0} over className={MARK_BOX} />;
  if (poll) return <InkArt drawing={SLIP_IN} still className={MARK_BOX} />;
  if (!answer.right && answer.fraction <= 0) {
    return <InkArt drawing={CORRECTED} still className={MARK_BOX} />;
  }
  return (
    <span
      className={cn("pointer-events-none relative", MARK_BOX)}
      aria-hidden="true"
      data-share={n1(answer.right ? 1 : answer.fraction)}
    >
      <svg viewBox="0 0 48 48" className="h-full w-full overflow-visible" focusable="false">
        <path className="ink-paint ink-fill-paper" d={disc(24, 25, 18)} />
        <path d={slicePath(24, 25, 17.6, 0, answer.right ? 1 : answer.fraction)} style={RIGHT} />
        <path className="ink-fill-ink" d={FACE_RIM} />
      </svg>
      {answer.right && <InkTick still className="absolute -right-1 -top-1 h-10 w-10" />}
    </span>
  );
}
