import { memo } from "react";
import { InkBox, InkLine } from "@/components/ink/diagram";
import { draftBox } from "@/lib/ink/draft";
import type { WorkingWindowMinutes } from "@/lib/sprints/calendar";
import type { CodeReviewWorkingWindow } from "@/lib/stores/workspace-types";

/** Monday first, as the sentence above it says the days. */
const DAYS = [
  { day: 1, name: "Mon" },
  { day: 2, name: "Tue" },
  { day: 3, name: "Wed" },
  { day: 4, name: "Thu" },
  { day: 5, name: "Fri" },
  { day: 6, name: "Sat" },
  { day: 0, name: "Sun" },
];

const LEFT = 42;
const TOP = 14;
const TALL = 84;
const WIDE = 27;
const STEP = 33;
/** Two lines of figures under each other need this much. */
const APART = 14;

const heightOf = (minute: number) => TOP + (minute / 1440) * TALL;

/** Where the counted hours start and end on a day drawn from midnight to midnight. */
export function countedSpan(window: WorkingWindowMinutes | undefined): [number, number] {
  return window ? [heightOf(window.startMinute), heightOf(window.endMinute)] : [TOP, TOP + TALL];
}

/**
 * The week the times are counted in: a column for each day, midnight to
 * midnight, the counted hours painted. A day off is an outline in dashes.
 */
export const WorkWeek = memo(function WorkWeek({
  days,
  window,
  minutes,
}: {
  /** 0 = Sunday, as the calendar has them. */
  days: readonly number[];
  /** The hours as typed, for the figures; none when whole days count. */
  window: CodeReviewWorkingWindow | undefined;
  minutes: WorkingWindowMinutes | undefined;
}) {
  const [from, to] = countedSpan(minutes);
  const mid = (from + to) / 2;
  const squeezed = to - from < APART;
  return (
    <svg
      viewBox="0 0 270 118"
      width={270}
      height={118}
      className="max-w-full shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      {DAYS.map(({ day, name }, i) => {
        const x = LEFT + i * STEP;
        const on = days.includes(day);
        return (
          <g key={day} data-day={name}>
            {on ? (
              <>
                <InkBox x={x} y={TOP} w={WIDE} h={TALL} r={3} seed={i + 1} />
                <path
                  className="ink-paint ink-fill-info"
                  d={`M${x + 1} ${from}H${x + WIDE - 1}V${to}H${x + 1}Z`}
                  data-counted=""
                />
                {minutes && (
                  <>
                    <InkLine from={[x, from]} to={[x + WIDE, from]} width={1.8} seed={i + 11} />
                    <InkLine from={[x, to]} to={[x + WIDE, to]} width={1.8} seed={i + 21} />
                  </>
                )}
              </>
            ) : (
              <path
                className="ink-rule ink-tone-sub"
                d={draftBox(x, TOP, WIDE, TALL, { seed: i + 1, r: 3 })}
                strokeWidth={1.4}
                strokeDasharray="4 4"
              />
            )}
            <text
              x={x + WIDE / 2}
              y={TOP + TALL + 16}
              textAnchor="middle"
              className="ink-word ink-word-sub"
            >
              {name}
            </text>
          </g>
        );
      })}
      {minutes && window && (
        <>
          <text
            x={LEFT - 5}
            y={(squeezed ? mid - APART / 2 : from) + 4}
            textAnchor="end"
            className="ink-word ink-word-sub"
          >
            {window.start}
          </text>
          <text
            x={LEFT - 5}
            y={(squeezed ? mid + APART / 2 : to) + 4}
            textAnchor="end"
            className="ink-word ink-word-sub"
          >
            {window.end}
          </text>
        </>
      )}
    </svg>
  );
});
