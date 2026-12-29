"use client";

import * as React from "react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

export interface ToggleOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  /** Accessible name when `label` isn't plain text (e.g. an icon or colour). */
  ariaLabel?: string;
  /** Extra context shown as a tooltip and read by screen readers. */
  description?: string;
  /**
   * A picture of this choice (lib/ink/drawings/options), for options that differ
   * in kind. It makes the option a tile: the drawing over the word, a tick on
   * its corner once it is chosen. Give it to every option of a group or to none.
   */
  art?: InkDrawing;
  disabled?: boolean;
}

export interface ToggleGroupProps<T extends string | number> {
  /** Names the group, e.g. "Impact" or "Health of Delivering value". */
  label: string;
  options: ToggleOption<T>[];
  value: T | null | undefined;
  onValueChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
  /** Tiles only: print each option's `description` under its word, where a finger can read it. */
  showDescriptions?: boolean;
  /** Ids of the hint and error that describe the group. */
  "aria-describedby"?: string;
}

/**
 * Focus the first enabled option of the ToggleGroup inside `scope`. For a
 * Clear that hides itself once its value is gone: focus would otherwise
 * fall to the page's body. With nothing checked that option is the group's
 * tab stop, and focusing it doesn't pick it.
 */
export function focusFirstOption(scope: ParentNode | null | undefined): void {
  scope?.querySelector<HTMLElement>('[role="radiogroup"] [role="radio"]:not([disabled])')?.focus();
}

/**
 * Single-choice segmented control with radio semantics.
 *
 * For scales and pickers that used to be rows of plain buttons whose state
 * was only a colour (traffic lights, RICE impact, chips): screen readers
 * hear "radio, checked, 2 of 5", and arrow keys move between options with
 * one tab stop for the group (WCAG 4.1.2, 1.4.1).
 */
export function ToggleGroup<T extends string | number>({
  label,
  options,
  value,
  onValueChange,
  className,
  size = "md",
  showDescriptions = false,
  "aria-describedby": describedBy,
}: ToggleGroupProps<T>) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.filter((o) => !o.disabled);
  const selectedIndex = options.findIndex((o) => o.value === value);
  // Roving tab stop: the checked option, else the first enabled one.
  const tabStop = selectedIndex >= 0 ? selectedIndex : options.indexOf(enabled[0]);

  const move = (from: number, delta: number) => {
    const n = options.length;
    for (let step = 1; step <= n; step++) {
      const i = (from + delta * step + n * n) % n;
      if (!options[i].disabled) {
        refs.current[i]?.focus();
        onValueChange(options[i].value);
        return;
      }
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-describedby={describedBy}
      className={cn(
        "inline-flex max-w-full flex-wrap gap-1",
        // Laid out as a grid, a tile is as wide as its cell, however narrow that is.
        options.some((o) => o.art) && "[&.grid>*]:min-w-0",
        className
      )}
    >
      {options.map((option, i) => {
        const checked = option.value === value;
        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.ariaLabel}
            title={option.description}
            disabled={option.disabled}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1);
              }
            }}
            className={cn(
              "inline-flex min-w-0 items-center justify-center rounded-md border font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              "disabled:cursor-not-allowed disabled:opacity-50",
              // 32/36 px with a mouse; 44 × 44 px at least on touch screens of
              // any width, so a one-letter option ("1", "No") is a full tap.
              size === "sm" ? "min-h-8 px-2.5 text-xs" : "min-h-9 px-3 text-sm",
              "pointer-coarse:min-h-11 pointer-coarse:min-w-11",
              option.art && "min-w-[6.5rem] flex-col justify-start gap-1 px-2.5 py-2 text-center",
              // On paper without its picture: the word in the middle, the tick before it.
              option.art &&
                "print:flex-row print:flex-wrap print:content-center print:justify-center",
              checked
                ? "border-accent bg-accent/15 text-text"
                : "border-border bg-card text-sub hover:border-accent/40 hover:text-text"
            )}
          >
            {option.art && <ChoicePicture drawing={option.art} chosen={checked} />}
            {typeof option.label === "string" ? (
              // A deck's or a person's name can be one long word: it breaks inside the button.
              <span className="min-w-0">{option.label}</span>
            ) : (
              option.label
            )}
            {option.art && showDescriptions && option.description && (
              // The button's title already says this to a screen reader.
              <span
                className="min-w-0 text-xs font-normal text-sub print:basis-full"
                aria-hidden="true"
              >
                {option.description}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
