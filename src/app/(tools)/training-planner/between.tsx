import { InkArt } from "@/components/ink/ink-art";
import { BREAK_CUP } from "@/lib/ink/drawings/options/training-planner";

/** The break between two modules: a cup and its minutes on the way from one to the next. Decorative. */
export function Between({ minutes = 0 }: { minutes?: number }) {
  if (minutes <= 0) return null;
  const thread = <span className="h-3 border-l-2 border-dotted border-text" />;
  return (
    <div aria-hidden="true" className="flex flex-col items-center gap-1" data-between={minutes}>
      {thread}
      {/* The cup stands on the line, its minutes beside it. */}
      <span className="relative text-xs text-sub">
        <InkArt drawing={BREAK_CUP} still rich prints className="h-10 w-10" />
        <span className="absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap">
          {minutes} min
        </span>
      </span>
      {thread}
    </div>
  );
}
