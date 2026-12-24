import { AlertTriangle } from "lucide-react";
import { QUESTION_FLAG_NAME, questionFlagText, type HiringQuestionFlag } from "@/lib/hiring/flags";
import { cn } from "@/lib/utils";

/**
 * A question's flags from the question checks: each flag's short name and
 * what it means for this question (past pay and a criminal record have
 * their own words). Advisory: they never stop a question being saved.
 */
export function FlagList({
  flags,
  text,
  className,
}: {
  flags: readonly HiringQuestionFlag[];
  /** The question's words. */
  text: string;
  className?: string;
}) {
  if (flags.length === 0) return null;
  return (
    <ul className={cn("space-y-1", className)}>
      {flags.map((f) => (
        <li key={f} className="flex min-w-0 items-start gap-1.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <span className="font-semibold">{QUESTION_FLAG_NAME[f]}:</span>{" "}
            {questionFlagText(f, text)}
          </span>
        </li>
      ))}
    </ul>
  );
}
