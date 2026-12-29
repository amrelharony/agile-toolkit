import { STICKERS } from "@/lib/ink/drawings/options/stickers";
import { cn } from "@/lib/utils";
import { InkArt } from "./ink-art";

/**
 * A reaction as a drawn sticker, a pale edge cut round it so it reads on any colour:
 * the board's stamps and a live room's reactions. An emoji without a drawing (an older
 * board, another version) shows as itself. Decorative: name the reaction beside it or
 * on its control.
 */
export function Sticker({ emoji, className }: { emoji: string; className?: string }) {
  const drawing = STICKERS[emoji];
  const box = cn("pointer-events-none inline-block h-6 w-6 shrink-0", className);
  if (!drawing)
    return (
      <span aria-hidden="true" className={cn(box, "text-center leading-none")}>
        {emoji}
      </span>
    );
  return (
    <span aria-hidden="true" className={cn(box, "relative")} data-sticker={drawing.name}>
      <svg
        viewBox="0 0 48 48"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        {drawing.strokes.map((s, i) => (
          <path
            key={i}
            d={s.d}
            fill={s.fill ? "var(--sticker-edge, var(--card))" : "none"}
            stroke="var(--sticker-edge, var(--card))"
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <InkArt drawing={drawing} still className="relative h-full w-full" />
    </span>
  );
}
