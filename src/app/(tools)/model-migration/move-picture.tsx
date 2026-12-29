/**
 * The move, drawn from what is typed: the two models with an arrow between
 * them, and each measured change as a bar from zero. All of it repeats the
 * fields beside it, so it is a picture only.
 */

import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { NEW_MODEL, OLD_MODEL } from "@/lib/ink/drawings/options/model-migration";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

function ModelBox({ name, label, art }: { name: string; label: string; art: InkDrawing }) {
  const named = name.trim() !== "";
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center gap-1 p-2 text-center",
        "@md:flex-row @md:gap-3 @md:px-3 @md:text-left",
        named
          ? "ink-box"
          : // The box's own size and corners, still to be inked.
            "rounded-lg border-[1.75px] border-dashed border-sub"
      )}
    >
      <InkArt drawing={art} still rich prints className="h-12 w-12 shrink-0" />
      <span className="flex min-h-10 min-w-0 items-center">
        <span
          className={cn(
            "line-clamp-2 text-sm [overflow-wrap:anywhere]",
            named ? "font-semibold text-text" : "text-sub"
          )}
        >
          {named ? name : label}
        </span>
      </span>
    </div>
  );
}

export function MovePicture({ from, to }: { from: string; to: string }) {
  return (
    <div className="mb-4 max-w-2xl @container" aria-hidden="true">
      <div className="flex items-center gap-1.5 @md:gap-3">
        <ModelBox name={from} label="From model" art={OLD_MODEL} />
        <svg viewBox="0 0 56 20" className="w-9 shrink-0 @md:w-14" focusable="false">
          <InkArrow from={[2, 10]} to={[54, 10]} head={11} width={3} seed={4} />
        </svg>
        <ModelBox name={to} label="To model" art={NEW_MODEL} />
      </div>
    </div>
  );
}

const NUMBER = /^([+\-\u2212\u2013]?)\s*(\d{1,4}(?:\.\d+)?)\s*(?:%|points?|pts?|pp)?$/i;

/** The change a field holds: a number with its sign, or null for anything it takes a reader to weigh. */
export function changeIn(typed: string | undefined): number | null {
  const found = NUMBER.exec(typed?.trim() ?? "");
  if (!found) return null;
  const size = Number(found[2]);
  return size === 0 ? 0 : found[1] && found[1] !== "+" ? -size : size;
}

/** The bar and the end of its scale: the next 1, 2 or 5 of a power of ten, and no less than `least`. */
export function changeBar(change: number, least: number) {
  const size = Math.abs(change);
  let end = least;
  while (end < size) end *= String(end).startsWith("2") ? 2.5 : 2;
  const width = (size / end) * 50;
  return { end, left: change < 0 ? 50 - width : 50, width };
}

/** A change to either side of zero: green where it helps, red where it harms. */
export function ChangeBar({
  typed,
  least,
  unit = "",
  helps,
}: {
  typed: string;
  /** The shortest scale it is drawn on. */
  least: number;
  unit?: string;
  helps: "up" | "down";
}) {
  const change = changeIn(typed);
  const bar = change === null ? null : changeBar(change, least);
  return (
    <div className="mt-2 px-1 text-xs text-sub" aria-hidden="true" data-change={change ?? ""}>
      <div className="relative h-5">
        <span className="absolute inset-x-0 top-1/2 border-t-2 border-dotted border-sub" />
        {bar && change !== 0 && (
          <span
            className={cn(
              "absolute inset-y-[3px] border-[1.5px] border-text [print-color-adjust:exact]",
              change! > 0 ? "rounded-r-[5px]" : "rounded-l-[5px]",
              change! > 0 === (helps === "up") ? "bg-success" : "bg-danger"
            )}
            style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
          />
        )}
        <span className="absolute inset-y-0 left-1/2 -ml-px w-0.5 rounded-full bg-text" />
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] whitespace-nowrap font-data">
        <span>{bar && `−${bar.end}${unit}`}</span>
        <span>0</span>
        <span className="text-right">{bar && `+${bar.end}${unit}`}</span>
      </div>
    </div>
  );
}
