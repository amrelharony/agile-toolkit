import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { printTheme, type PrintThemeName } from "@/lib/comics/print-themes";
import { HABIT_MARK } from "@/lib/ink/drawings/options/book";
import { cn } from "@/lib/utils";

/** The colours a mark is drawn in: its poster's print colour, and the ink printed on it. */
export function printInk(theme: PrintThemeName): CSSProperties {
  const { colour, ink } = printTheme(theme);
  return { background: colour, color: ink, "--text": ink, "--card": colour } as CSSProperties;
}

/** A habit's picture alone, in the ink of whatever printed colour it lies on. */
export function HabitGlyph({ theme, className }: { theme: PrintThemeName; className?: string }) {
  return <InkArt drawing={HABIT_MARK[theme]} still className={className} />;
}

/**
 * A story's habit as a small printed square: one picture a habit, on the colour
 * its poster and kudos card are printed in. Decorative.
 */
export function HabitMark({ theme, className }: { theme: PrintThemeName; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-habit={theme}
      // The frame is the page's own ink: the print's is as dark as the dark theme's ground.
      className={cn(
        "ink-slot pointer-events-none inline-flex h-8 w-8 shrink-0 overflow-hidden rounded-[5px_4px_6px_4px] border-[1.5px] border-text",
        className
      )}
    >
      <span className="flex h-full w-full items-center justify-center" style={printInk(theme)}>
        <HabitGlyph theme={theme} className="h-[78%] w-[78%]" />
      </span>
    </span>
  );
}
