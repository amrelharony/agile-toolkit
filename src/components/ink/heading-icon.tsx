import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { seedFrom } from "@/lib/ink/rng";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** The states a mark can be painted in; anything else takes the tool's own colour. */
export type MarkTone = "success" | "warning" | "danger" | "info";

/** The state an icon's own colour class names ("text-warning"), if it names one. */
export function markToneOf(className: string | undefined): MarkTone | undefined {
  const named = className?.match(/(?:^|\s)text-(success|warning|danger|destructive|info)(?![\w-])/);
  if (!named) return undefined;
  return named[1] === "destructive" ? "danger" : (named[1] as MarkTone);
}

/** A dab, or a strip of tape, of its own: the same words always give the same one. */
export function turnOf(seed: string, spread = 360): CSSProperties {
  const at = (seedFrom(seed) % 997) / 997;
  return { "--turn": `${Math.round((at - 0.5) * spread * 10) / 10}deg` } as CSSProperties;
}

/** Paints everything inside in one colour: the dabs, tape and cards read --tool-pigment. */
export function paintedIn(tone: InkTone | undefined): CSSProperties | undefined {
  return tone && ({ "--tool-pigment": PIGMENT_VAR[tone] } as CSSProperties);
}

interface HeadingIconProps {
  icon: LucideIcon;
  /** Seeds the dab's shape: usually the heading's words. */
  seed?: string;
  /** The icon's size and colour. Default `h-4 w-4 text-accent`. */
  className?: string;
  tone?: MarkTone;
}

/**
 * A heading's icon on a dab of watercolour in the tool's own colour (DNA-SPEC
 * §9). The box is the icon's own, so a heading measures what it did without the
 * dab. Server-safe, no hooks, decorative: the words beside it carry the name.
 */
export function HeadingIcon({ icon: Icon, seed, className, tone }: HeadingIconProps) {
  return (
    <span
      aria-hidden="true"
      className="tone-mark"
      data-tone={tone ?? markToneOf(className)}
      style={turnOf(seed ?? Icon.displayName ?? "")}
    >
      <Icon className={cn("h-4 w-4 shrink-0 text-accent", className)} aria-hidden="true" />
    </span>
  );
}
