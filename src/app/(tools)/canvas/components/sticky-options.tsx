"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { STICKY_SHAPES, type StickyShape } from "../constants";
import { useCanvasStore } from "../use-canvas-store";

const SHAPES = Object.keys(STICKY_SHAPES) as StickyShape[];
export const STICKY_SHAPE_NAMES: Record<StickyShape, string> = {
  standard: "Standard",
  square: "Square",
  wide: "Wide",
};

/**
 * The box a click gives the next sticky: standard, square or wide, each
 * drawn in its own proportions (a radiogroup: one Tab stop, the arrows
 * pick). Kept as the Sticky's own (lib/tool-styles), so the board, the
 * rail's options, the phone's peek and the many-stickies dialog agree.
 */
export function StickyShapePicker({
  touch = false,
  className,
}: {
  /** 44 px high, for a sheet. */
  touch?: boolean;
  className?: string;
}) {
  const shape = useCanvasStore((s) => s.toolStyles.sticky?.shape) ?? "standard";
  const rememberStyle = useCanvasStore((s) => s.rememberStyle);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (id: StickyShape) =>
    rememberStyle("sticky", { shape: id === "standard" ? undefined : id });
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (i + step + SHAPES.length) % SHAPES.length;
    refs.current[next]?.focus();
    pick(SHAPES[next]);
  };
  return (
    // Wraps: in the narrow sheet at a board's side, Wide was out of sight.
    <div
      role="radiogroup"
      aria-label="Sticky size"
      className={cn("flex flex-wrap gap-1", className)}
    >
      {SHAPES.map((id, i) => {
        const on = id === shape;
        const { w, h } = STICKY_SHAPES[id];
        return (
          <button
            key={id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => pick(id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-md px-2 text-xs transition-colors",
              touch ? "h-11" : "h-8 pointer-coarse:h-11",
              on ? "bg-accent/20 text-accent" : "text-text/85 hover:bg-surface-deep hover:text-text"
            )}
          >
            <span
              aria-hidden="true"
              className="shrink-0 rounded-[2px] border border-current"
              style={{ width: w / 16, height: h / 16 }}
            />
            {STICKY_SHAPE_NAMES[id]}
          </button>
        );
      })}
    </div>
  );
}
