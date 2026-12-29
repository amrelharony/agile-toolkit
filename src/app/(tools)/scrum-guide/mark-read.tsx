"use client";

import { StepMark } from "@/components/ink/ink-circle";
import { Button } from "@/components/ui/button";
import type { GuideSectionId } from "@/lib/scrum-guide/ids";
import { cn } from "@/lib/utils";
import { readReadingPlace, setPartRead, useGuideReading } from "./reading-store";

/**
 * "Mark this part read" on each of the Guide's 8 top-level parts: a toggle
 * kept in this viewer's reading place. A client island in the
 * server-rendered Reader; until the store has loaded it shows unread, as the
 * server rendered it.
 */
export function MarkRead({ id, title }: { id: GuideSectionId; title: string }) {
  const read = useGuideReading((s) => readReadingPlace(s).read.includes(id));
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-pressed={read}
      aria-label={`Mark this part read: ${title}`}
      onClick={() => setPartRead(id, !read)}
      className={cn("gap-1.5 [&_svg]:size-5", read ? "font-semibold text-success" : "text-sub")}
    >
      <StepMark state={read ? "done" : "next"} decorative className="h-5 w-5" />
      Mark this part read
    </Button>
  );
}
