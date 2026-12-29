import { draftBox, nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import { seedFrom } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[8, 8]],
  2: [
    [4.6, 4.8],
    [11.4, 11.2],
  ],
  3: [
    [4.4, 4.6],
    [8, 8],
    [11.6, 11.4],
  ],
  4: [
    [4.8, 4.8],
    [11.2, 4.8],
    [4.8, 11.2],
    [11.2, 11.2],
  ],
  5: [
    [4.6, 4.6],
    [11.4, 4.6],
    [8, 8],
    [4.6, 11.4],
    [11.4, 11.4],
  ],
  6: [
    [4.8, 4.2],
    [11.2, 4.2],
    [4.8, 8],
    [11.2, 8],
    [4.8, 11.8],
    [11.2, 11.8],
  ],
};
const FACES = Object.fromEntries(
  Object.entries(PIPS).map(([n, at]) => [n, at.map(([x, y]) => disc(x, y, 1.45)).join("")])
) as Readonly<Record<string, string>>;

const DIE = draftBox(0.8, 0.8, 14.4, 14.4, { seed: 4, r: 3.4 });
const DIE_LINE = nib(DIE, 1.6, 3);
const LIES = ["translate(1.6 6.4) rotate(-9 8 8)", "translate(19 1.6) rotate(12 8 8)"];

/** One of a die's six faces, always the same one for the same words. */
export const faceOf = (words: string) => (seedFrom(words) % 6) + 1;

/** Two dice as they fell, for the retro nobody chose. Decorative. */
export function SurpriseDice({
  faces,
  className,
}: {
  faces: readonly [number, number];
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 37 24"
      className={cn("h-7 w-[2.7rem] shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-dice={faces.join("+")}
    >
      {LIES.map((lie, i) => (
        <g key={lie} transform={lie}>
          <path className="ink-paint ink-fill-paper" style={{ opacity: 1 }} d={DIE} />
          {i === 1 && (
            <path
              className="ink-paint"
              style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
              d={DIE}
            />
          )}
          <path className="ink-fill-ink" d={DIE_LINE} />
          <path className="ink-fill-ink" d={FACES[faces[i]] ?? FACES[1]} />
        </g>
      ))}
    </svg>
  );
}
