/**
 * What the Picker's quick answers look like: the dice as they fell, the coin's
 * upper side, a thumb, a letter's tile. Each is worked out from the pick's own
 * words. Decorative: the answer stands under it in words.
 */

import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { ThumbSign } from "@/components/ink/hand-sign";
import { DICE, DIE_FACE, HEADS, TAILS, TICKET, WHEEL } from "@/lib/ink/drawings/options/picker";
import { PIGMENT_VAR } from "@/lib/ink/types";
import type { PickKind } from "@/lib/picker/model";
import { cn } from "@/lib/utils";

interface Pick {
  kind: PickKind;
  result: string;
  detail: string;
}

/** What each die shows, from "4 + 2 = 6" and "2d6"; null when the words aren't a roll. */
export function rollOf({ result, detail }: { result: string; detail: string }): {
  sides: number;
  rolls: number[];
} | null {
  const sides = Number(/^\d+d(\d+)$/.exec(detail)?.[1]);
  const rolls = result
    .split("=")[0]
    .split("+")
    .map((n) => Number(n.trim() || NaN));
  const fell = rolls.every((n) => Number.isInteger(n) && n >= 1 && n <= sides);
  return DICE[sides] && fell ? { sides, rolls } : null;
}

/** Where a die's dots go, in steps from the middle of its face. */
const DOTS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[0, 0]],
  2: [
    [-1, 1],
    [1, -1],
  ],
  3: [
    [-1, 1],
    [0, 0],
    [1, -1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

/** One die: dots on a six-sided one, the number on any other. */
function Die({ sides, value, many }: { sides: number; value: number; many: boolean }) {
  const [x, y] = DIE_FACE[sides];
  return (
    <span className="relative block min-w-0 max-w-20 flex-1" data-die={value}>
      <InkArt drawing={DICE[sides]} still rich className="block h-auto w-full" />
      {sides === 6 ? (
        <svg
          viewBox="0 0 48 48"
          className="absolute inset-0 h-full w-full print:hidden"
          focusable="false"
        >
          {DOTS[value].map(([dx, dy]) => (
            <circle
              key={`${dx}${dy}`}
              cx={x + dx * 7.6}
              cy={y + dy * 7.6}
              r={2.7}
              className="fill-text"
            />
          ))}
        </svg>
      ) : (
        // Its number as the style's own content: the words under it say it once.
        <span
          className={cn(
            "absolute -translate-x-1/2 -translate-y-1/2 font-data font-bold leading-none text-text before:content-[attr(data-n)] print:hidden",
            // Many dice are small on a phone: the paper round the number keeps it off their edges.
            many
              ? "text-xs [-webkit-text-stroke:3px_var(--card)] [paint-order:stroke_fill] sm:text-lg"
              : "text-lg"
          )}
          style={{ left: `${(x / 48) * 100}%`, top: `${(y / 48) * 100}%` }}
          data-n={value}
        />
      )}
    </span>
  );
}

/** The picture over a quick answer. A number and a letter are written on theirs instead. */
export function AnswerPicture({ pick }: { pick: Pick }) {
  if (pick.kind === "dice") {
    const roll = rollOf(pick);
    if (!roll) return null;
    return (
      <span
        className="ink-slot flex w-full items-center justify-center gap-1.5 sm:gap-3"
        aria-hidden="true"
      >
        {roll.rolls.map((value, i) => (
          <Die key={i} sides={roll.sides} value={value} many={roll.rolls.length > 3} />
        ))}
      </span>
    );
  }
  if (pick.kind === "coin")
    return (
      <InkArt
        drawing={pick.result === "Tails" ? TAILS : HEADS}
        still
        rich
        className="ink-slot h-20 w-20"
      />
    );
  if (pick.kind === "yes-no")
    return <ThumbSign thumb={pick.result === "No" ? "down" : "up"} className="h-20 w-20" />;
  return null;
}

/** The dashed place a quick answer lands in: a die nobody has rolled yet. */
export function AnswerPlace() {
  return (
    <svg
      viewBox="0 0 48 48"
      className="h-20 w-20 print:hidden"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M4.6 14.8L14 5.6L43.2 5L43.8 33.8L34.4 43.6L5 44ZM4.6 14.8L34 14.6L43.2 5M34 14.6L34.4 43.6"
        className="ink-rule ink-tone-sub"
        strokeWidth={1.4}
        strokeDasharray="2.6 2.6"
      />
    </svg>
  );
}

/** The small picture before a recent pick: what it was picked with, and how that came out. */
export function PickPicture({ pick }: { pick: Pick }) {
  const size = "h-7 w-7 shrink-0";
  switch (pick.kind) {
    case "wheel":
      return <InkArt drawing={WHEEL} still className={size} />;
    case "dice":
      return <InkArt drawing={DICE[rollOf(pick)?.sides ?? 6]} still className={size} />;
    case "coin":
      return <InkArt drawing={pick.result === "Tails" ? TAILS : HEADS} still className={size} />;
    case "yes-no":
      return <ThumbSign thumb={pick.result === "No" ? "down" : "up"} className={size} />;
    case "number":
      return <InkArt drawing={TICKET} still className={size} />;
    case "letter":
      return (
        <span
          className={cn(
            size,
            "ink-note flex items-center justify-center text-xs font-bold text-text before:content-[attr(data-n)]"
          )}
          style={WOODEN}
          aria-hidden="true"
          data-n={pick.result}
        />
      );
    case "role":
      return <PersonBadge name={pick.result} className={size} />;
  }
}

export const WOODEN = { "--note": PIGMENT_VAR.wood } as CSSProperties;
