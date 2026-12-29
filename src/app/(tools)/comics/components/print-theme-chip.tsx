import { cn } from "@/lib/utils";
import { printTheme, type PrintThemeName } from "@/lib/comics/print-themes";
import { HabitGlyph, printInk } from "../../book/habit-mark";

/** A cloth bookmark, notched at its loose end. */
const NOTCHED = "[clip-path:polygon(0_0,100%_0,calc(100%-0.4rem)_50%,100%_100%,0_100%)]";

/**
 * An episode's habit, in the colour its poster and kudos card are printed in,
 * after its own small mark. Like a kudos card, the colours are the print's in
 * every page theme, always a fill under their own ink (lib/comics/print-themes).
 */
export function PrintThemeChip({
  theme,
  className,
}: {
  theme: PrintThemeName;
  className?: string;
}) {
  return (
    // The outline is a slip of the page's ink the same shape, a hair larger.
    <span className={cn("inline-flex rounded-l-[3px] bg-text p-[1.5px]", NOTCHED, className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-l-sm py-0.5 pl-1.5 pr-4 text-xs font-semibold",
          NOTCHED
        )}
        style={printInk(theme)}
      >
        <HabitGlyph theme={theme} className="h-[1.125rem] w-[1.125rem] shrink-0" />
        {printTheme(theme).name}
      </span>
    </span>
  );
}
