import { InkArt } from "@/components/ink/ink-art";
import { DEBT_START_DICE, diceFromDebt, type DebtChoice } from "@/lib/flow-games/dice-of-debt";
import type { DebtSprint } from "@/lib/flow-games/state";
import { draftBox, nib } from "@/lib/ink/draft";
import { TYPED_TOTAL } from "@/lib/ink/drawings/options/flow-games";
import { disc } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** The debt dice, drawn. All decorative: the sums beside them are the words. */

const FACE = draftBox(2, 2, 20, 20, { seed: 4, r: 4.6 });
const FACE_LINE = nib(FACE, 1.8, 3);
const [NEAR, MID, FAR] = [7.2, 12, 16.8];
/** Where the pips of 1 to 6 sit. */
const PLACES: readonly (readonly [number, number])[][] = [
  [[MID, MID]],
  [
    [NEAR, FAR],
    [FAR, NEAR],
  ],
  [
    [NEAR, FAR],
    [MID, MID],
    [FAR, NEAR],
  ],
  [
    [NEAR, NEAR],
    [FAR, NEAR],
    [NEAR, FAR],
    [FAR, FAR],
  ],
  [
    [NEAR, NEAR],
    [FAR, NEAR],
    [MID, MID],
    [NEAR, FAR],
    [FAR, FAR],
  ],
  [
    [NEAR, NEAR],
    [NEAR, MID],
    [NEAR, FAR],
    [FAR, NEAR],
    [FAR, MID],
    [FAR, FAR],
  ],
];
const PIPS = PLACES.map((spots) => spots.map(([x, y]) => disc(x, y, 2)).join(""));

/** A die that was rolled, showing its face. */
export function DieFace({ face, className }: { face: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-6 w-6 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-face={face}
    >
      <path className="ink-paint ink-fill-paper" d={FACE} />
      <path className="ink-fill-ink" d={FACE_LINE} />
      <path className="ink-fill-ink" d={PIPS[face - 1]} />
    </svg>
  );
}

/** The faces a sprint's total came from; none when the team typed its total. */
export const facesOf = (s: Pick<DebtSprint, "faces" | "rolled">): readonly number[] =>
  s.faces ? s.faces.slice(0, s.rolled) : [];

const TURNS = ["-rotate-3", "rotate-2", "-rotate-1", "rotate-3"];

/** One sprint's dice in the table, over the sum they make; a slip and pencil for a typed total. */
export function Rolled({ sprint }: { sprint: DebtSprint }) {
  if (!sprint.faces)
    return <InkArt drawing={TYPED_TOTAL} still className="mb-0.5 h-[1.375rem] w-[1.375rem]" />;
  return (
    <span className="mb-0.5 flex flex-wrap gap-0.5" aria-hidden="true">
      {facesOf(sprint).map((face, i) => (
        <DieFace key={i} face={face} className="h-[1.375rem] w-[1.375rem]" />
      ))}
    </span>
  );
}

/** The latest roll as it lies on the table, and what it adds up to. */
export function LastRoll({ sprint }: { sprint: DebtSprint }) {
  const faces = facesOf(sprint);
  return (
    <div aria-hidden="true">
      <p className="text-xs text-sub">Sprint {sprint.n}</p>
      <div className="mt-1 flex min-h-11 flex-wrap items-center gap-1.5">
        {faces.length > 0 ? (
          faces.map((face, i) => (
            <DieFace
              key={i}
              face={face}
              className={cn("h-10 w-10 sm:h-11 sm:w-11", TURNS[i % 4])}
            />
          ))
        ) : (
          <InkArt drawing={TYPED_TOTAL} still rich prints className="h-11 w-11 shrink-0" />
        )}
        <span className="ml-1 font-data text-2xl text-text">= {sprint.value}</span>
      </div>
    </div>
  );
}

/* ── The dice of the next sprint ─────────────────────────────────────── */

type DieState = "roll" | "spent" | "lost" | "rush" | "none";

/**
 * What becomes of each die this sprint: still to roll, spent on a choice, or lost to
 * debt; then the place of the extra one that rushing gives.
 */
export function sprintDice(debt: number, choice: DebtChoice): DieState[] {
  const have = diceFromDebt(debt);
  const spent = Math.min(have, (choice.tidy ? 1 : 0) + (choice.automate ? 2 : 0));
  return [
    ...Array.from(
      { length: DEBT_START_DICE },
      (_, i): DieState => (i < have - spent ? "roll" : i < have ? "spent" : "lost")
    ),
    choice.rush ? "rush" : "none",
  ];
}

const TOP = "M20 3.6L35.4 11.4L20 19.4L4.6 11.4Z";
const LEFT = "M4.6 11.4L20 19.4L20 37L4.8 28.6Z";
const RIGHT = "M35.4 11.4L35.2 28.6L20 37L20 19.4Z";
const CUBE_LINE = nib(
  "M20 3.6L35.4 11.4L35.2 28.6L20 37L4.8 28.6L4.6 11.4L20.2 3.4M4.8 11.6L20 19.4L35.2 11.6M20 19.6L20 36.8",
  2.2,
  4
);
const CUBE_PIPS =
  disc(20, 11.4, 2.9, 1.6) +
  disc(9.4, 18.4, 1.4, 2.1) +
  disc(15.2, 29, 1.4, 2.1) +
  disc(24.6, 30.6, 1.4, 2.1) +
  disc(27.7, 24, 1.4, 2.1) +
  disc(30.8, 17.6, 1.4, 2.1);
const CRACK = nib("M22.6 5L18.4 11.8L23.2 16.4L18 22L22.6 27.4L18.8 36", 2.8, 6);
const SPEED = nib("M1.6 14L-5.4 14.2M1.4 21L-8 21.2M1.8 28L-4.6 28.2", 2.2, 3);
const HOLLOW = `${TOP}${LEFT}${RIGHT}`;

/** One die before the roll. A die that is spent or lost keeps its place, so nothing moves. */
function Cube({ state }: { state: DieState }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className="pointer-events-none block h-auto w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-die={state}
    >
      {state === "roll" || state === "rush" ? (
        <>
          <path className="ink-paint ink-fill-paper" d={HOLLOW} />
          <path
            className={cn("ink-paint", state === "rush" && "ink-fill-danger")}
            d={RIGHT}
            style={state === "rush" ? undefined : TOOL_PAINT}
          />
          <path
            className={cn("ink-tint", state === "rush" && "ink-fill-danger")}
            d={LEFT}
            style={state === "rush" ? { opacity: 0.4 } : { ...TOOL_PAINT, opacity: 0.4 }}
          />
          <path className="ink-fill-ink" d={CUBE_LINE} />
          <path className="ink-fill-ink" d={CUBE_PIPS} />
          {state === "rush" && <path className="ink-fill-ink" d={SPEED} />}
        </>
      ) : state === "lost" ? (
        <>
          <path className="ink-paint ink-fill-paper" d={HOLLOW} />
          <path className="ink-fill-sub" d={CUBE_LINE} />
          <path className="ink-fill-danger" d={CRACK} />
        </>
      ) : (
        state === "spent" && (
          <path
            className="ink-rule ink-tone-sub"
            d={HOLLOW}
            strokeWidth={1.6}
            strokeDasharray="2.6 3"
          />
        )
      )}
    </svg>
  );
}
const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/**
 * The dice of the sprint about to be played: whole ones to roll, dashed ones spent on
 * a choice, cracked ones lost to debt, and the extra one for rushing. The sum under
 * them says the same in words.
 */
export function SprintDice({ debt, choice }: { debt: number; choice: DebtChoice }) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      {sprintDice(debt, choice).map((state, i) => (
        // They share one line at any width: a wrapped place would open and close a gap.
        <span
          key={i}
          className={cn("min-w-0 max-w-9 flex-1", i === DEBT_START_DICE && "ml-1.5 sm:ml-3")}
        >
          <Cube state={state} />
        </span>
      ))}
    </div>
  );
}
