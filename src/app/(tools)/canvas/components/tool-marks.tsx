import { forwardRef } from "react";
import type { LucideIcon, LucideProps } from "lucide-react";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";

/**
 * The board's tools, drawn with one pen (DNA-SPEC §9): line in the colour of
 * the words round it, and at most a touch of paint under it. They stand where
 * an icon does and take what an icon takes, so the rail, the dock, the Tools
 * sheet and the strip share them (lib/tool-catalog).
 *
 * A tool that lays down a colour wears it: whoever draws the icon sets
 * MARK_PAINT on it or round it.
 */

/** The colour the tool lays down next: a note's paper, a pen's ink. */
export const MARK_PAINT = "--mark-paint";

/** The pen's weight in a mark's 24 units: 1.5 px at the rail's size. */
const PEN = 1.6;

interface Paint {
  d: string;
  /** The pigment, or `own`: the colour the tool lays down, whole. */
  tone: InkTone | "own";
  /** For `own`, what it's painted in while nobody has said. */
  plain?: string;
}

interface Mark {
  paint?: readonly Paint[];
  /** A line in the colour the tool lays down, and how wide. */
  ink?: { d: string; w: number; see?: number };
  line: string;
  /** A strip of tape over the lines. */
  tape?: string;
}

function mark(name: string, { paint, ink, line, tape }: Mark): LucideIcon {
  const Drawn = forwardRef<SVGSVGElement, LucideProps>(function ToolMark(
    { size = 24, color = "currentColor", strokeWidth = PEN, absoluteStrokeWidth, ...rest },
    ref
  ) {
    return (
      <svg
        ref={ref}
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke={color}
        strokeWidth={absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        data-mark={name}
        {...rest}
      >
        {ink && (
          <path
            d={ink.d}
            strokeWidth={ink.w}
            opacity={ink.see}
            style={{ stroke: `var(${MARK_PAINT}, currentColor)` }}
          />
        )}
        {paint?.map((p) =>
          p.tone === "own" ? (
            <path
              key={p.d}
              d={p.d}
              stroke="none"
              style={{ fill: `var(${MARK_PAINT}, ${p.plain ?? "currentColor"})` }}
            />
          ) : (
            <path key={p.d} className={`ink-paint ink-fill-${p.tone}`} d={p.d} stroke="none" />
          )
        )}
        <path d={line} />
        {tape && <path className="ink-paint ink-fill-warning opacity-90" d={tape} stroke="none" />}
      </svg>
    );
  });
  Drawn.displayName = name;
  return Drawn;
}

// ── Modes: line alone, as they put nothing on the board ─────────────────

export const SelectMark = mark("select", {
  line: "M5.2 3.5Q11.8 6.3 19.6 10.4Q15.2 11.3 13.1 13Q11.5 15 10.3 19.4Q7.6 11.6 5.2 3.5Z",
});

export const PanMark = mark("pan", {
  line:
    "M7.7 13.3V6.9Q7.8 5.5 9 5.5Q10.2 5.6 10.2 7V11M10.2 10.9V4.6Q10.3 3.2 11.6 3.2Q12.8 3.3 12.8 4.7V10.8" +
    "M12.8 10.8V5.5Q12.9 4.2 14.1 4.3Q15.3 4.4 15.3 5.8V11.2M15.3 11.2V8.1Q15.5 6.8 16.7 7Q17.9 7.2 17.8 8.6V14.3" +
    "Q17.5 20.6 12.4 20.7Q9.2 20.7 7.5 17.9L4.3 13.2Q3.5 11.8 4.7 11.1Q5.9 10.6 6.8 11.8L7.7 13.3",
});

// ── Notes ───────────────────────────────────────────────────────────────

/** A note as the board has it, its corner turned up at the foot. */
export const StickyMark = mark("sticky", {
  paint: [
    {
      d: "M4.7 4.6Q12 4 19.4 4.4Q19.9 12 19.4 19.4Q14.2 19.7 9.6 19.4L4.8 14.8Q4.4 9.6 4.7 4.6Z",
      tone: "own",
      plain: "color-mix(in srgb, var(--pigment-warning) 60%, transparent)",
    },
  ],
  line: "M4.7 4.6Q12 4 19.4 4.4Q19.9 12 19.4 19.4Q14.2 19.7 9.6 19.4L4.8 14.8Q4.4 9.6 4.7 4.6ZM4.8 14.8Q7.4 14.5 9.5 14.9Q9.8 17 9.6 19.4",
});

export const CardMark = mark("card", {
  paint: [{ d: "M3.3 5.9Q12 5.3 20.8 5.7L20.9 9.9Q12 9.6 3.3 10Z", tone: "accent2" }],
  line: "M3.3 5.9Q12 5.3 20.8 5.7Q21.2 12 20.7 18.3Q12 18.7 3.4 18.4Q2.9 12 3.3 5.9ZM3.3 10Q12 9.6 20.9 9.9M6.4 13.4L14 13.2M6.4 15.8L11 15.7",
});

export const TextMark = mark("text", {
  line: "M5.2 7.8L5.1 4.8Q12 4.3 18.9 4.7L18.9 7.7M12 4.6Q11.8 12 12.1 19.4M9.1 19.5L15.1 19.3",
});

export const ManyMark = mark("many-notes", {
  paint: [
    { d: "M3 3.6L10.6 3.3L10.9 10.4L3.2 10.6Z", tone: "warning" },
    { d: "M13.6 4.2L20.9 4.6L20.5 11.6L13.3 11.2Z", tone: "danger" },
    { d: "M7.6 13.5L15.2 13.2L15.5 20.4L7.9 20.7Z", tone: "info" },
  ],
  line: "M3 3.6L10.6 3.3L10.9 10.4L3.2 10.6ZM13.6 4.2L20.9 4.6L20.5 11.6L13.3 11.2ZM7.6 13.5L15.2 13.2L15.5 20.4L7.9 20.7Z",
});

// ── Shapes: their sides run a little past the corners, as on the board ──

export const RectMark = mark("rect", {
  paint: [{ d: "M4.6 6.1L19.3 5.7L19.6 18.1L4.7 18.4Z", tone: "accent2" }],
  line: "M3.5 6.1L20.5 5.7M19.3 4.5L19.6 19.3M20.7 18.1L3.5 18.4M4.7 19.6L4.6 4.9",
});

export const EllipseMark = mark("ellipse", {
  paint: [{ d: disc(12, 12, 8.8, 7.2), tone: "accent2" }],
  line: ring(12, 12, 8.8, 7.2, -2.1, 0.45),
});

export const DiamondMark = mark("diamond", {
  paint: [{ d: "M12.2 2.9L20.9 11.8L12 21L3.1 12.2Z", tone: "accent2" }],
  line: "M12.2 2.9Q16.4 7.6 20.9 11.8Q16.2 16.3 12 21Q7.5 16.4 3.1 12.2Q7.6 7.7 12.2 2.9Z",
});

export const TriangleMark = mark("triangle", {
  paint: [{ d: "M12.1 4L20.7 19.2L3.3 19.4Z", tone: "accent2" }],
  line: "M12.1 4Q16.1 11.6 20.7 19.2Q12 19.6 3.3 19.4Q7.9 11.9 12.1 4Z",
});

/** Two of the shapes behind More shapes: a drum of data and a box with six sides. */
export const ShapesMark = mark("more-shapes", {
  paint: [
    { d: "M12.7 5.9L16.8 3.4L21 5.8L21 10.6L16.9 13.1L12.8 10.7Z", tone: "accent2" },
    {
      d: "M3 11.6Q3.2 9.7 7.6 9.7Q12 9.7 12.2 11.6V19Q11.9 21 7.6 21Q3.3 21 3 19Z",
      tone: "accent",
    },
  ],
  line:
    "M12.7 9.2V5.9L16.8 3.4L21 5.8L21 10.6L16.9 13.1L15.1 12" +
    "M3 11.6Q3.2 9.7 7.6 9.7Q12 9.7 12.2 11.6V19Q11.9 21 7.6 21Q3.3 21 3 19ZM3 11.6Q3.4 13.5 7.6 13.5Q11.8 13.5 12.2 11.6",
});

// ── Lines ───────────────────────────────────────────────────────────────

export const LineMark = mark("line", { line: "M4.3 19.3Q11.4 12.6 19.7 4.8" });

export const ArrowMark = mark("arrow", {
  line: "M3.4 12.4Q11.4 11.7 20.2 12M14.3 6.5Q16.9 9.7 20.4 12Q16.9 14.2 14.1 17.6",
});

export const ConnectorMark = mark("connector", {
  paint: [
    { d: "M3 4.2L10.4 3.9L10.6 9.4L3.2 9.6Z", tone: "accent2" },
    { d: "M13.2 15L20.8 14.7L21 20.2L13.4 20.4Z", tone: "accent2" },
  ],
  line: "M3 4.2L10.4 3.9L10.6 9.4L3.2 9.6ZM13.2 15L20.8 14.7L21 20.2L13.4 20.4ZM10.6 6.6Q17.3 6 17.1 14.1M14.7 11.7L17.1 14.4L19.4 11.6",
});

// ── The Pen's kit ───────────────────────────────────────────────────────

/** A nib, dipped: its point and the stroke it leaves are in its ink. */
export const PenMark = mark("pen", {
  paint: [{ d: "M4.7 16.9Q5.5 12.9 7.3 9.6L14.5 16.8Q10.7 18.4 4.7 16.9Z", tone: "own" }],
  ink: { d: "M4.6 20.9Q11.6 22 20.2 20.6", w: 2.2 },
  line: "M4.6 18.6Q5.4 11.6 8.4 7.5L12.6 4.5L18.8 10.7L15.8 14.9Q11.6 17.9 4.6 18.6ZM5 18.2L11 12.2M12.2 11A1.2 1.2 0 1 1 12.2 11.1M12.6 4.5L14.4 2.8L20.5 8.9L18.8 10.7",
});

/** A marker over the see-through band it leaves. */
export const HighlighterMark = mark("highlighter", {
  paint: [{ d: "M8.4 10.2L6.3 14.1L4.4 16.9L7 19L9.9 17.7L13.8 15.6Z", tone: "own" }],
  ink: { d: "M3.6 20.6L20.4 20.2", w: 3.6, see: 0.5 },
  line: "M13.7 3.2L20.7 10.2L13.8 15.6L8.4 10.2ZM8.4 10.2L6.3 14.1L9.9 17.7L13.8 15.6M6.3 14.1L4.4 16.9L7 19L9.9 17.7",
});

export const EraserMark = mark("eraser", {
  paint: [
    {
      d: "M8.5 8.6L15.9 16L12.1 19.6L8.6 19.6L3.8 14.9Q3 13.9 3.9 13Z",
      tone: "plum",
    },
  ],
  line: "M8.6 19.6L3.8 14.9Q3 13.9 3.9 13L12.9 4.3Q13.9 3.5 14.8 4.4L20.1 9.6Q20.9 10.6 20 11.6L12.1 19.6M8.5 8.6L15.9 16M8.6 19.6Q14 19.9 20.8 19.5",
});

/** A pointer, its beam and the red dot it throws. */
export const LaserMark = mark("laser", {
  paint: [{ d: disc(5.8, 5.9, 2.9), tone: "danger" }],
  line:
    "M15 11.6L20.8 17.5Q21.5 19.2 20.4 20.4Q19.1 21.5 17.5 20.8L11.7 15Z" +
    "M17.4 14L14 17.3M11.4 11.5L10.3 10.4" +
    ring(5.8, 5.9, 1.2, 1.2, -2.3, 0.2) +
    "M5.9 1.7V2.3M1.7 5.9H2.3M9.3 2.4L8.9 2.8M2.5 9.4L2.9 9",
});

// ── What holds things ───────────────────────────────────────────────────

export const ImageMark = mark("image", {
  paint: [
    { d: disc(15.7, 8.7, 1.9), tone: "warning" },
    {
      d: "M3.4 15.9L8.3 11.1Q9.8 10.2 11.1 11.6L14.2 14.9Q15.9 12.7 17.3 13.7L20.7 16.6L20.6 19.1Q12 19.5 3.5 19.2Z",
      tone: "success",
    },
  ],
  line:
    "M3.4 5.1Q12 4.6 20.7 4.9Q21.1 12 20.6 19.1Q12 19.5 3.5 19.2Q3 12 3.4 5.1Z" +
    `M3.4 15.9L8.3 11.1Q9.8 10.2 11.1 11.6L14.2 14.9Q15.9 12.7 17.3 13.7L20.7 16.6${ring(15.7, 8.7, 1.7, 1.7, -2.3, 0.3)}`,
});

/** A frame as the board has it: its name's tab, and the tape that holds two of its corners. */
export const FrameMark = mark("frame", {
  paint: [
    { d: "M4.6 7.4L4.7 4.8Q4.8 3.9 5.7 3.9L9.7 3.8Q10.6 3.9 10.9 4.8L11.7 7.2Z", tone: "accent2" },
  ],
  line: "M3.6 7.5Q12 7 20.3 7.3Q20.7 13.2 20.2 19.6Q12 20 3.7 19.7Q3.2 13.4 3.6 7.5ZM4.6 7.4L4.7 4.8Q4.8 3.9 5.7 3.9L9.7 3.8Q10.6 3.9 10.9 4.8L11.7 7.2",
  tape: "M17 8.1L21.2 4.3L23.2 6.5L19 10.3ZM0.8 20.5L5 16.7L7 18.9L2.8 22.7Z",
});

export const KanbanMark = mark("kanban", {
  paint: [
    { d: "M4.8 7.2L7.4 7.1V10.7L4.8 10.8Z", tone: "accent2" },
    { d: "M4.8 12.4L7.4 12.3V15.9L4.8 16Z", tone: "accent2" },
    { d: "M10.7 7.1L13.3 7V10.6L10.7 10.7Z", tone: "warning" },
    { d: "M16.6 7L19.2 6.9V10.5L16.6 10.6Z", tone: "success" },
  ],
  line: "M3.1 4.8Q12 4.3 20.9 4.7Q21.2 12 20.8 19.3Q12 19.7 3.2 19.5Q2.8 12 3.1 4.8ZM9.1 4.6V19.5M15 4.6V19.4",
});

export const TableMark = mark("table", {
  paint: [{ d: "M3.2 5Q12 4.5 20.8 4.9V9.4L3.1 9.6Z", tone: "accent" }],
  line: "M3.2 5Q12 4.5 20.8 4.9Q21.1 12 20.7 19.1Q12 19.5 3.3 19.3Q2.8 12 3.2 5ZM3.1 9.6L20.9 9.4M3.1 14.5L20.9 14.3M9.5 9.5V19.4",
});

export const MindMapMark = mark("mind-map", {
  paint: [
    { d: disc(6.9, 12, 4.2, 3.4), tone: "accent" },
    { d: "M14.7 4.3L21.1 4L21.2 8.6L14.8 8.8Z", tone: "accent2" },
    { d: "M14.7 15.4L21.1 15.1L21.2 19.7L14.8 19.9Z", tone: "plum" },
  ],
  line: `${ring(6.9, 12, 4.2, 3.4, -2.2, 0.3)}M10.7 10.4Q13.6 9.9 14.7 6.6M10.7 13.6Q13.6 14.1 14.7 17.5M14.7 4.3L21.1 4L21.2 8.6L14.8 8.8ZM14.7 15.4L21.1 15.1L21.2 19.7L14.8 19.9Z`,
});

export const TimerMark = mark("timer", {
  paint: [{ d: "M12 13.6V6.4A7.2 7.2 0 0 1 18.6 16.4Z", tone: "warning" }],
  line: `${ring(12, 13.6, 7.6, 7.6, -2.1, 0.3)}M10 2.8L14 2.7M12 2.9V5.8M18.3 6.8L19.6 5.6M12 13.6V9.2`,
});

/** Two cards out of a planning-poker hand. */
export const VoteMark = mark("vote", {
  paint: [
    {
      d: "M10.5 6.2L19 7.3Q19.7 7.5 19.6 8.3L18.2 19.8Q18 20.7 17.1 20.6L8.8 19.5Q8 19.3 8.1 18.5L9.5 7Q9.7 6.2 10.5 6.2Z",
      tone: "accent3",
    },
  ],
  line: "M10.5 6.2L19 7.3Q19.7 7.5 19.6 8.3L18.2 19.8Q18 20.7 17.1 20.6L8.8 19.5Q8 19.3 8.1 18.5L9.5 7Q9.7 6.2 10.5 6.2ZM7.8 17.4L4.6 8.4Q4.4 7.5 5.2 7.2L12.3 4.5Q13.2 4.3 13.5 5.1L13.9 6.4M15.6 10.7L12.8 10.4L12.4 13.2Q15 12.7 14.9 14.7Q14.6 16.8 11.9 16.2",
});

export const CommentMark = mark("comment", {
  paint: [
    {
      d: "M4.2 5.4Q12 4.4 19.8 5.3Q20.8 10.4 19.9 15.2Q15.6 16.2 11.4 16L7.1 20.3L7.2 15.8Q5.4 15.6 4.1 15.1Q3.3 10.2 4.2 5.4Z",
      tone: "accent3",
    },
  ],
  line: "M4.2 5.4Q12 4.4 19.8 5.3Q20.8 10.4 19.9 15.2Q15.6 16.2 11.4 16L7.1 20.3L7.2 15.8Q5.4 15.6 4.1 15.1Q3.3 10.2 4.2 5.4ZM8 9L16.1 8.8M8.1 12L13 11.9",
});

/** The Widgets: four things, none like the next. */
export const WidgetsMark = mark("widgets", {
  paint: [
    { d: "M3.4 3.8L10.4 3.4L10.7 10.3L3.6 10.6Z", tone: "accent2" },
    { d: disc(17.1, 7.1, 3.7), tone: "warning" },
    { d: disc(7, 17.2, 3.7, 3.4), tone: "accent" },
    { d: "M14.6 13.3L21.3 14.7L20 21.2L13.3 19.9Z", tone: "accent3" },
  ],
  line: `M3.4 3.8L10.4 3.4L10.7 10.3L3.6 10.6Z${ring(17.1, 7.1, 3.7, 3.7, -2.2, 0.3)}M17.1 7.1V4.9${ring(7, 17.2, 3.7, 3.4, -1.9, 0.3)}M14.6 13.3L21.3 14.7L20 21.2L13.3 19.9Z`,
});

/** Every tool at once: a pot of them on the desk. */
export const ToolsMark = mark("tools", {
  paint: [
    { d: "M5.7 12.4Q12 12.8 18.3 12.3L17.2 20.4Q12 21.1 6.8 20.5Z", tone: "accent" },
    { d: "M7.8 12.3L5.7 6L6.4 3.1L8.7 5L10.6 12.3Z", tone: "warning" },
  ],
  line: "M5.7 12.4Q12 12.8 18.3 12.3L17.2 20.4Q12 21.1 6.8 20.5ZM7.8 12.3L5.7 6L6.4 3.1L8.7 5L10.6 12.3M5.7 6L8.7 5M12.6 12.3L12.7 3.7L15.4 3.8L15.2 12.3M12.7 6.3H13.8M12.7 8.8H13.8M17.1 12.2L20.2 6.2",
});
