/**
 * "How it's going": the community's fire, bright while nothing stands out, low
 * at a line or two and embers past that, beside the lines themselves, each with
 * a small sign of what it is about.
 */

import { InkArt } from "@/components/ink/ink-art";
import { FIRE_ART, FIRE_LOW, SIGN_ART } from "@/lib/ink/drawings/options/community-of-practice";
import type { InkDrawing } from "@/lib/ink/types";

/** What each line is about, by how communityHealth words it (lib/community/health.ts). */
const ABOUT: readonly [RegExp, keyof typeof SIGN_ART][] = [
  [/^(The last session was on|No session has been logged)/, "late"],
  [/^Attendance is falling/, "attendance"],
  [/^(No core members|Only 1 core member)/, "core"],
  [/ has waited \d+ days? for a session\.$/, "topic"],
  [/^“/, "pulse"],
];

/** The sign for a line, or none for one worded another way. */
export const signFor = (line: string): keyof typeof SIGN_ART | undefined =>
  ABOUT.find(([words]) => words.test(line))?.[1];

/** The fire for how many lines there are. */
export const fireFor = (lines: number): InkDrawing =>
  lines === 0 ? FIRE_ART.active : lines < 3 ? FIRE_LOW : FIRE_ART.resting;

export function HealthLines({ lines }: { lines: readonly string[] }) {
  return (
    <div className="rounded-md border border-border bg-card p-4 @container">
      <div className="flex flex-col items-center gap-4 @md:flex-row">
        <InkArt drawing={fireFor(lines.length)} still rich className="h-28 w-28 shrink-0" />
        {lines.length === 0 ? (
          <p className="min-w-0 text-sm text-sub">
            Nothing stands out. This looks at how regularly it meets, attendance, its core members,
            topics waiting a long time and the pulse.
          </p>
        ) : (
          <ul
            aria-label="How it's going"
            className="w-full min-w-0 space-y-3 text-sm text-text @md:w-auto @md:flex-1"
          >
            {lines.map((line) => {
              const sign = signFor(line);
              return (
                <li key={line} className="flex items-center gap-3">
                  {sign && <InkArt drawing={SIGN_ART[sign]} still className="h-9 w-9 shrink-0" />}
                  <span className="min-w-0 break-words">{line}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
