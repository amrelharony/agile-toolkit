import { nib } from "@/lib/ink/draft";
import { dot, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";

export type MoodLevel = 1 | 2 | 3 | 4 | 5;

const HEAD = nib(ring(20, 20.4, 15.4, 15, -2.2, 0.34), 2.6, 3);
const WASH = washPath({ cx: 21.4, cy: 21.6, rx: 16.4, ry: 15.4, seed: 12 }, 0.12);
const EYES = `${dot(14.6, 17.4)}${dot(25.4, 17.2)}`;

/** Each face's paint, its lines, and an open mouth where it has one. */
const FACES: Record<MoodLevel, { tone: InkTone; lines: string[]; eyes?: string; mouth?: string }> =
  {
    1: {
      tone: "danger",
      eyes: EYES,
      lines: ["M10.4 14.4L15.8 11.8", "M29.6 14.2L24.2 11.6", "M13.2 28.8Q20 21.4 26.8 28.6"],
    },
    2: { tone: "wood", eyes: EYES, lines: ["M14 27.6Q20 23.8 26 27.4"] },
    3: { tone: "warning", eyes: EYES, lines: ["M14.2 26.2Q20 26.8 25.8 25.8"] },
    4: { tone: "moss", eyes: EYES, lines: ["M13.4 24Q20 30.6 26.8 23.8"] },
    5: {
      tone: "success",
      lines: ["M11.6 18.2Q14.4 13.6 17.2 17.8", "M22.8 17.8Q25.6 13.4 28.4 18"],
      mouth: "M12.8 23Q20 23.8 27.4 22.8Q26.4 31.6 20 31.6Q13.8 31.4 12.8 23Z",
    },
  };

/** Any score as one of the five faces: `score` out of `max`, counting from `min`. */
export function moodLevel(score: number, max: number, min = 1): MoodLevel {
  const share = max > min ? (score - min) / (max - min) : 1;
  return (Math.round(Math.max(0, Math.min(1, share)) * 4) + 1) as MoodLevel;
}

/**
 * One of five drawn faces, from unhappy (1) to delighted (5). It never stands
 * alone: the words or number beside it say what was chosen, so it is decorative.
 */
export function MoodFace({
  level,
  lines = false,
  className,
}: {
  level: MoodLevel;
  /** The pen's lines alone, in the text's colour: on a ground that has the mood's colour already. */
  lines?: boolean;
  className?: string;
}) {
  const face = FACES[level];
  const ink = lines ? "fill-current" : "ink-fill-ink";
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("pointer-events-none h-8 w-8 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-mood={level}
    >
      {!lines && <path className={`ink-paint ink-fill-${face.tone}`} d={WASH} />}
      <path className={ink} d={HEAD} />
      {face.eyes && (
        <path
          className={cn("ink-rule", lines ? "stroke-current" : "ink-tone-ink")}
          d={face.eyes}
          strokeWidth={3.4}
        />
      )}
      {!lines && face.mouth && <path className="ink-paint ink-fill-paper" d={face.mouth} />}
      {[...face.lines, ...(face.mouth ? [face.mouth] : [])].map((d, i) => (
        <path key={d} className={ink} d={nib(d, 2.6, i + 5)} />
      ))}
    </svg>
  );
}
