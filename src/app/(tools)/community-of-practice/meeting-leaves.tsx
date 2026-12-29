/**
 * The next meeting days as leaves of a calendar on one line, the next of them
 * painted, with how far apart they are written between. Decorative: the
 * sentence under them says the same days.
 */

import { Fragment } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import type { CommunityCadence } from "@/lib/stores/workspace-types";

const APART: Readonly<Record<CommunityCadence, string>> = {
  weekly: "1 week",
  fortnightly: "2 weeks",
  monthly: "1 month",
  quarterly: "3 months",
};

export function MeetingLeaves({
  days,
  every,
}: {
  days: readonly string[];
  every: CommunityCadence;
}) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true" data-meetings={days.length}>
      {days.map((day, i) => (
        <Fragment key={day}>
          {i > 0 && (
            <span className="min-w-12 pb-4 text-center text-xs text-sub">
              {APART[every]}
              <span className="mt-0.5 block border-t-2 border-dotted border-text" />
            </span>
          )}
          <CalendarLeaf date={day} tone={i > 0 ? "paper" : undefined} />
        </Fragment>
      ))}
    </div>
  );
}
