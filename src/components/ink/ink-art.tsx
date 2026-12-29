import { Fragment, memo, useId, type CSSProperties } from "react";
import type { InkDrawing, InkStroke } from "@/lib/ink/types";
import { SPOT_PEN } from "@/lib/ink/types";
import { castsShadow, pressPath } from "@/lib/ink/press";
import { glazePath, washEdgePath, washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";

interface InkArtProps {
  drawing: InkDrawing;
  className?: string;
  /**
   * Line boil (the hand-animation wobble) while the nearest `.ink-host` is
   * hovered with a mouse. Off under reduced motion and in high contrast.
   */
  boil?: boolean;
  /** Draw it finished, with no ink-in: for art that repeats down a page. */
  still?: boolean;
  /**
   * The full picture: lines with pen pressure, a second glaze of colour over
   * each wash and fill, and a flat shadow under each sheet of paper not marked
   * `cut`. For art shown at about 56 px and up; smaller than that nobody can
   * see it, and the plain line costs less.
   */
  rich?: boolean;
  /**
   * It prints, as pen lines: for the picture that data lies on (pins on a map).
   * Any other drawing stays off the paper.
   */
  prints?: boolean;
  /** Milliseconds before the first stroke starts. */
  delay?: number;
  /** Rough time the whole drawing takes to ink in. */
  pace?: number;
}

/** Per-element custom properties the ink keyframes read. */
function delayStyle(ms: number): CSSProperties {
  return { "--ink-delay": `${Math.round(ms)}ms` } as CSSProperties;
}

/** Strokes that move together, in one `ink-part` group, kept in drawing order. */
interface Run {
  part?: string;
  from: number;
  strokes: InkStroke[];
}

function runsOf(strokes: InkStroke[]): Run[] {
  const runs: Run[] = [];
  strokes.forEach((s, i) => {
    const run = runs[runs.length - 1];
    if (run && run.part === s.part) run.strokes.push(s);
    else runs.push({ part: s.part, from: i, strokes: [s] });
  });
  return runs;
}

interface Nib {
  /** The outline each stroke is clipped to, in drawing order. */
  outlines: string[];
  /** Whether that stroke's paper casts a shadow. */
  shadows: boolean[];
}

/** Worked out once per drawing: inking in again, or a second copy, reuses it. */
const nibs = new WeakMap<InkDrawing, Nib>();

function nibOf(drawing: InkDrawing): Nib {
  let nib = nibs.get(drawing);
  if (!nib) {
    const pen = drawing.pen ?? SPOT_PEN;
    nib = {
      outlines: drawing.strokes.map((s, i) => pressPath(s.d, { width: s.w ?? pen, seed: i + 1 })),
      shadows: drawing.strokes.map(castsShadow),
    };
    nibs.set(drawing, nib);
  }
  return nib;
}

/**
 * Hand-inked spot art from a drawing in lib/ink/drawings (DNA-SPEC §9).
 *
 * Not a client component and no state, on purpose: server pages (EmptyState,
 * the 404) render it into their HTML, so the ink draws itself at first paint
 * with no JavaScript. Every colour is a theme token class, the SVG is
 * decorative (`aria-hidden`), and pointer events pass through it, so it never
 * gets in the way of a control or of Amr's hit test.
 *
 * A `rich` line is still one stroke along its centreline, so it inks in the
 * same way: the stroke is drawn wide and clipped to the outline the nib leaves.
 *
 * Memoised, because a tool page redraws its header art on every key pressed in
 * the tool, with the same drawing each time.
 */
export const InkArt = memo(function InkArt({
  drawing,
  className,
  boil = false,
  still = false,
  rich = false,
  prints = false,
  delay = 0,
  pace = 900,
}: InkArtProps) {
  // Colons are legal in an id but not in every engine's url(#…) lookup.
  const id = `ink${useId().replace(/[^\w-]/g, "")}`;
  const pen = drawing.pen ?? SPOT_PEN;
  const strokes = drawing.strokes;
  const step = strokes.length > 1 ? Math.min(140, pace / (strokes.length - 1)) : 0;
  const lift = Math.round(pen * 11) / 10;
  const nib = rich ? nibOf(drawing) : null;

  const stroke = (s: InkStroke, i: number) => {
    const at = delay + i * step;
    const width = s.w ?? pen;
    const shape = s.fillD ?? s.d;
    return (
      <Fragment key={i}>
        {nib?.shadows[i] && (
          <path
            className="ink-shade"
            d={shape}
            transform={`translate(${lift} ${lift})`}
            style={delayStyle(at + step)}
          />
        )}
        {s.fill && rich && drawing.opaque && s.fill !== "paper" && (
          <path className="ink-fill ink-fill-paper" d={shape} style={delayStyle(at + step)} />
        )}
        {s.fill && (
          <path className={`ink-fill ink-fill-${s.fill}`} d={shape} style={delayStyle(at + step)} />
        )}
        {s.fill && rich && s.fill !== "paper" && (
          <path
            className={`ink-glaze ink-fill-${s.fill}`}
            d={shape}
            transform={`translate(${lift / 2} ${lift / 2})`}
            style={delayStyle(at + step * 2)}
          />
        )}
        <path
          className={`ink-line ink-tone-${s.tone ?? "ink"}`}
          d={s.d}
          pathLength={1}
          strokeWidth={rich ? Math.round(width * 23) / 10 : width}
          clipPath={rich ? `url(#${id}-${i})` : undefined}
          style={delayStyle(at)}
        />
      </Fragment>
    );
  };

  return (
    <svg
      viewBox={drawing.viewBox}
      className={cn(
        "ink-art",
        boil && "ink-boil",
        still && "ink-still",
        rich && "ink-rich",
        className
      )}
      aria-hidden="true"
      focusable="false"
      data-ink={drawing.name}
      data-paper={prints ? "lines" : undefined}
    >
      {nib && (
        <defs>
          {strokes.map((_, i) => (
            <clipPath key={i} id={`${id}-${i}`}>
              <path d={nib.outlines[i]} />
            </clipPath>
          ))}
        </defs>
      )}
      {drawing.washes?.map((w, i) => (
        <g key={`w${i}`} className={cn("ink-wash-group", drawing.bleed && "ink-bleed")}>
          <path
            className={`ink-wash ink-fill-${w.tone}`}
            d={washPath(w)}
            style={delayStyle(delay)}
          />
          {rich && (
            <path
              className={`ink-wash ink-fill-${w.tone}`}
              d={glazePath(w)}
              style={delayStyle(delay + 260)}
            />
          )}
          <path
            className={`ink-wash-edge ink-tone-${w.tone}`}
            d={washEdgePath(w)}
            style={delayStyle(delay)}
          />
        </g>
      ))}
      {runsOf(strokes).map((run) => {
        const drawn = run.strokes.map((s, k) => stroke(s, run.from + k));
        if (!run.part) return <Fragment key={run.from}>{drawn}</Fragment>;
        return (
          <g key={run.from} className={`ink-part ink-part-${run.part}`}>
            {drawn}
          </g>
        );
      })}
    </svg>
  );
});
