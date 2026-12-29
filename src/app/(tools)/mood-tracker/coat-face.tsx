import { memo } from "react";
import { MoodFace } from "@/components/ink/mood-face";
import type { MoodScore } from "@/lib/team/mood";
import { cn } from "@/lib/utils";
import { FACES } from "./faces";

/** A face in line only, for a mood that isn't picked or sits on a coat already. */
export const LineFace = memo(function LineFace({
  score,
  className,
}: {
  score: MoodScore;
  className?: string;
}) {
  return <MoodFace level={score} lines className={className} />;
});

/** A face on its mood's coat, the same one everywhere on the page. The mood is said in words beside it. */
export const CoatFace = memo(function CoatFace({
  score,
  className,
}: {
  score: MoodScore;
  /** Its size. Default `h-6 w-6`. */
  className?: string;
}) {
  const face = FACES[score - 1];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none inline-flex h-6 w-6 shrink-0 rounded-full [print-color-adjust:exact]",
        face.bg,
        face.text,
        className
      )}
      data-coat={score}
    >
      <MoodFace level={score} lines className="h-full w-full" />
    </span>
  );
});
