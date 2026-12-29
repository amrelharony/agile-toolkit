import { MiniCard, drawnOnly } from "@/components/ink/play-card";

/**
 * A size as the small card it was played on: the value is its text, once, so it
 * reads the same in a sentence ("· 5 pts") or on its own. A deck of your own can
 * hold words, and a word needs a wider card than a number does.
 */
export function ValueCard({ value, className }: { value: string; className?: string }) {
  if (value.trim().length <= 3 || drawnOnly(value)) {
    return <MiniCard value={value} className={className} />;
  }
  return (
    <span className="inline-flex min-h-7 min-w-0 max-w-full items-center rounded-[0.3rem] border-[1.5px] border-text/70 bg-card px-1.5 py-0.5 font-data text-xs font-bold leading-tight text-text [overflow-wrap:anywhere]">
      {value}
    </span>
  );
}
