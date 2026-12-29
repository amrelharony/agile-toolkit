"use client";

import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { themed } from "@/lib/utils/theme-color";

interface StatCardProps {
  /** Mandatory: short label (e.g. "Cycle avg", "Predictability"). */
  label: string;
  /**
   * The headline value. Accepts `React.ReactNode` so tools can adorn the
   * value with inline icons or trend chips (e.g. mood-tracker shows the
   * average score alongside a Heart icon).
   */
  value: React.ReactNode;
  /** Optional unit suffix that renders smaller next to the value (e.g. "d", "%"). */
  unit?: string;
  /** Sub-line under the value (e.g. "±1.2", "completed"). */
  hint?: string;
  /** Lucide icon. Optional — when present, drives the accent chip / inline icon. */
  icon?: LucideIcon;
  /**
   * What the figure counts, drawn (lib/ink/drawings/options). It takes the icon's
   * place, in the card's top right corner, clear of the label and the number.
   */
  art?: InkDrawing;
  /** Colour for the icon + chip background (brand hexes follow the theme). Defaults to accent. */
  iconColor?: string;
  /**
   * Visual variant:
   *   - `default` (velocity-style): icon-chip + medium card, big numbers (text-3xl).
   *     Best for hero stats at the top of a tool, 2-4 across a row.
   *   - `compact` (kanban-style): inline icon next to label + smaller card,
   *     `font-data text-2xl`. Best for dense KPI rows.
   */
  variant?: "default" | "compact";
  /** Override the value's color (e.g. "text-accent" for emphasis). */
  valueClassName?: string;
  /** Additional classes to spread on the outer Card. */
  className?: string;
  /**
   * Semantic tone — applies a coordinated card background + border + value
   * colour. Use for state-driven KPIs (e.g. an "Overloads" tile that should
   * tint red when > 0 cap-violations exist). Defaults to `"default"` (the
   * neutral surface tones).
   *
   * `tone` is applied AFTER `className` and `valueClassName`, so explicit
   * overrides at the call site win — but most tools should reach for the
   * tone prop instead of duplicating the `bg-danger/5 border-danger/40`
   * class combo across files.
   */
  tone?: "default" | "danger" | "warning" | "success";
}

const TONE_CARD_CLASS: Record<NonNullable<StatCardProps["tone"]>, string> = {
  default: "bg-surface border-border",
  // R10: `danger` is not a defined Tailwind color → these classes
  // resolved to nothing and danger-tone stat cards had NO tint.
  // `destructive` is the shadcn-mapped, theme-aware token.
  danger: "bg-destructive/5 border-destructive/40",
  warning: "bg-warning/5 border-warning/40",
  success: "bg-success/5 border-success/40",
};

const TONE_VALUE_CLASS: Record<NonNullable<StatCardProps["tone"]>, string> = {
  default: "",
  danger: "text-destructive",
  warning: "text-warning",
  success: "text-success",
};

/**
 * Unified KPI / stat tile used across every tool's hero strip.
 *
 * Replaces ~12 hand-rolled implementations. Two variants cover the two
 * shapes that exist today (velocity hero-stat with the colored chip, and
 * the more common kanban / dependency-map / scrum-of-scrums dense KPI
 * row). Picking a variant is a 1-word change; no inheritance gymnastics.
 *
 * Mobile-first: padding scales 16 → 20 px, label uses `text-xs` (≈ 12 px)
 * for readability on phones, value uses the existing px-anchored
 * `text-2xl`/`text-3xl` design tokens.
 */
export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
  art,
  iconColor,
  variant = "default",
  valueClassName,
  className,
  tone = "default",
}: StatCardProps) {
  const Icon = art ? undefined : icon;
  // "20d" and "52%" are one word; "21 sprints" is two, also when it is read aloud.
  const apart = unit !== undefined && /^[a-z]{2}/i.test(unit);
  const accent = iconColor ? themed(iconColor) : "var(--accent)";
  // Compose tone classes first so explicit `className` / `valueClassName`
  // overrides at the call site take precedence.
  const cardToneClass = TONE_CARD_CLASS[tone];
  const valueToneClass = TONE_VALUE_CLASS[tone];
  // The tile hangs on the page by a strip of tape, in the tool's colour or its
  // state's, and its icon sits on a dab of the same (globals.css, .taped).
  const mark = tone === "default" ? undefined : tone;
  const tape = turnOf(label, 7);
  const dab = turnOf(`${label} icon`);
  const picture = art && (
    <InkArt
      drawing={art}
      still
      rich
      className={cn(
        "float-right -mr-1 -mt-1 mb-1 ml-2",
        variant === "compact"
          ? // A narrow tile has no room for it beside a word like "Conformance".
            "hidden h-9 w-9 @[9rem]:block sm:h-10 sm:w-10"
          : "hidden h-11 w-11 @[10rem]:block sm:h-12 sm:w-12"
      )}
    />
  );

  if (variant === "compact") {
    return (
      <Card className={cn("taped", cardToneClass, className)} data-tone={mark} style={tape}>
        <CardContent className="p-3 @container sm:p-4">
          {picture}
          {/* The label wraps to a second line instead of truncating: in a
              2-up row on a phone "To commit (P85)" lost its "(P85)". The icon
              sits on the first line (`items-start`, and `mt-px` centres the
              14 px icon on the 16 px line, as `items-center` did). */}
          <div className="text-xs text-sub mb-1 flex min-h-8 items-start gap-1 min-w-0">
            {Icon && (
              <span className="tone-mark mr-1.5" data-tone={mark} style={dab} aria-hidden="true">
                <Icon className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 line-clamp-3 break-words">{label}</span>
          </div>
          <div
            className={cn(
              // Fluid value — scales from ~1.25 rem on 320 px phones to
              // 1.5 rem on desktop — so dense KPI rows (2-up on phone) still
              // read cleanly without truncating multi-digit values. A narrow
              // tile in a row on a tablet keeps the phone's size: "4.7 days"
              // broke in two.
              "font-data text-xl text-text break-words leading-tight @[8rem]:text-[clamp(1.25rem,3.5vw,1.5rem)]",
              // A word too long for the room beside the picture goes under it, whole.
              picture && "inline-block max-w-full align-top",
              valueToneClass,
              valueClassName
            )}
          >
            {value}
            {unit && (
              <span className={cn("text-sub text-sm", !apart && "ml-1")}>
                {apart && " "}
                {unit}
              </span>
            )}
          </div>
          {hint && <div className="text-xs text-sub mt-1">{hint}</div>}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn("taped", cardToneClass, className)} data-tone={mark} style={tape}>
      <CardContent className="p-4 @container sm:p-5">
        {picture}
        <div className="flex min-h-10 items-start gap-2 sm:gap-3 mb-2 sm:mb-3 min-w-0">
          {Icon && (
            <span className="tone-mark m-1.5" data-tone={mark} style={dab} aria-hidden="true">
              <Icon className="w-5 h-5" style={{ color: accent }} />
            </span>
          )}
          <span className="min-w-0 line-clamp-3 break-words text-xs text-sub @[9rem]:sm:text-sm">
            {label}
          </span>
        </div>
        <div
          className={cn(
            "items-baseline gap-1.5 flex-wrap",
            picture ? "inline-flex max-w-full align-top" : "flex"
          )}
        >
          <span
            className={cn(
              // Fluid value: 1.5 rem (24 px) on phones → 1.875 rem (30 px)
              // on desktop. Replaces the static text-2xl→text-3xl jump so
              // tiles breathe consistently across viewports.
              "min-w-0 font-data font-bold text-text text-[clamp(1.5rem,4vw,1.875rem)] leading-tight break-words",
              valueToneClass,
              valueClassName
            )}
          >
            {value}
          </span>
          {apart && " "}
          {unit && <span className="text-sm text-sub">{unit}</span>}
        </div>
        {hint && <div className="text-xs text-sub mt-1">{hint}</div>}
      </CardContent>
    </Card>
  );
}
