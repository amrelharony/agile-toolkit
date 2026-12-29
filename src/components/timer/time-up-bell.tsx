import { InkArt } from "@/components/ink/ink-art";
import { RINGING_BELL } from "@/lib/ink/drawings/options/timer";
import { cn } from "@/lib/utils";

/** The bell that rings beside a clock at zero. Decorative: the words beside it say so too. */
export function TimeUpBell({ className }: { className?: string }) {
  return <InkArt drawing={RINGING_BELL} still className={cn("shrink-0", className)} />;
}
