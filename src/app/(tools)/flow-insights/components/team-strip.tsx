/**
 * Who stayed, joined and left, sprint by sprint: a head for each person who
 * stayed, a badge with a plus for each who joined, and a dashed ring for each
 * who left, stepping off the end. It says when the team changed, never why.
 * Decorative: the table under it has every name and number.
 */

import { Initials, initialsOf, PersonBadge } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import type { StabilityRow } from "@/lib/flow/stability";

/** A long team is cut here; the count that is left out stands after it. */
export const HEADS_SHOWN = 12;
export const NAMES_SHOWN = 5;

function More({ n }: { n: number }) {
  return n > 0 ? <span className="font-data text-xs text-sub">+{n}</span> : null;
}

export function TeamStrip({ rows }: { rows: readonly StabilityRow[] }) {
  return (
    <div aria-hidden="true" className="@container divide-y divide-border" data-team-strip="">
      {rows.map((r) => {
        // The first sprint has none before it: everybody in it is simply there.
        const stayed = r.pct === null ? r.people : r.stayed;
        return (
          <div
            key={r.sprintId}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 text-sm @lg:grid-cols-[10rem_3rem_minmax(0,1fr)]"
          >
            <span className="truncate text-text">{r.name}</span>
            <span className="text-right font-data text-text">
              {r.pct === null ? "—" : `${r.pct}%`}
            </span>
            <span className="col-span-2 flex min-h-8 flex-wrap items-center gap-1 @lg:col-span-1">
              <Tally
                shape="head"
                count={stayed}
                limit={HEADS_SHOWN}
                more={false}
                className="items-center"
                itemClassName="h-6 w-6"
              />
              <More n={stayed - HEADS_SHOWN} />
              {r.joined.slice(0, NAMES_SHOWN).map((name) => (
                <span key={`in-${name}`} className="relative ml-1.5 inline-flex" data-joined="">
                  <PersonBadge name={name} className="h-8 w-8" />
                  <span className="absolute -left-1.5 -top-1 grid h-4 w-4 place-items-center rounded-full border-[1.5px] border-text bg-card">
                    <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" focusable="false">
                      <path
                        className="ink-rule ink-tone-success"
                        d="M5 1.4L5.1 8.6M1.4 5.1L8.6 5"
                        strokeWidth={2}
                      />
                    </svg>
                  </span>
                </span>
              ))}
              <More n={r.joined.length - NAMES_SHOWN} />
              {r.left.length > 0 && (
                <svg viewBox="0 0 26 12" className="ml-2 h-3 w-6" focusable="false">
                  <path
                    className="ink-rule ink-tone-sub"
                    d="M1.4 6.2Q12 5.4 23.4 6M18.6 2L24 6L18.8 10.2"
                    strokeWidth={1.8}
                  />
                </svg>
              )}
              {r.left.slice(0, NAMES_SHOWN).map((name) => (
                <span
                  key={`out-${name}`}
                  className="grid h-8 w-8 place-items-center rounded-full border-[1.5px] border-dashed border-sub text-xs font-semibold text-sub"
                  data-left=""
                >
                  <Initials>{initialsOf(name)}</Initials>
                </span>
              ))}
              <More n={r.left.length - NAMES_SHOWN} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
