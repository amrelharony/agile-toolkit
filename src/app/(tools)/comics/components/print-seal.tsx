import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { printTheme, type PrintThemeName } from "@/lib/comics/print-themes";
import { cn } from "@/lib/utils";

/** Four hands' worth of rings, so seals side by side don't look stamped by a machine. */
const RIMS = [0, 1, 2, 3].map((i) =>
  nib(ring(20, 20, 17.4 - (i % 2) * 0.5, 17 + (i % 2) * 0.4, -2.4 + i * 0.7, 0.3), 2.6, i + 2)
);

/**
 * An episode's number on its poster's printed colour, inked round by hand, the
 * colour a hair off its line as cheap print is. The number is in the colour's own
 * ink, and well inside it. Decorative: the words beside it name the episode.
 */
export function PrintSeal({
  ep,
  theme,
  className,
}: {
  ep: number;
  theme: PrintThemeName;
  className?: string;
}) {
  const { colour, ink } = printTheme(theme);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative isolate flex h-9 w-9 shrink-0 items-center justify-center font-data text-sm font-bold [print-color-adjust:exact]",
        className
      )}
      style={{ color: ink }}
    >
      <svg
        viewBox="0 0 40 40"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
        focusable="false"
      >
        <circle cx={21} cy={21.2} r={17.4} style={{ fill: colour }} />
        <path className="ink-fill-ink" d={RIMS[ep % RIMS.length]} />
      </svg>
      {String(ep).padStart(2, "0")}
    </span>
  );
}
