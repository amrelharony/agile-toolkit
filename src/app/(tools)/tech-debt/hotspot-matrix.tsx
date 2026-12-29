/**
 * The hotspot map: open debt on a ruled sheet of five by five, impact up the
 * side and effort along the top. It stays a table: the numbers are its cells.
 */

import { InkArt } from "@/components/ink/ink-art";
import { RuledSheet } from "@/components/ink/ruled-sheet";
import { draftBox, draftHead, draftLine, nib } from "@/lib/ink/draft";
import { FLAG_PLANTED } from "@/lib/ink/drawings/options/signs";
import { COBWEB } from "@/lib/ink/drawings/options/tech-debt";
import { cn } from "@/lib/utils";
import { heatTone } from "./analysis";

const IMPACTS = [5, 4, 3, 2, 1] as const;
const EFFORTS = [1, 2, 3, 4, 5] as const;

/** The most slips a pile shows; past that only the number grows. */
export const PILE_MAX = 5;
/** How far each slip sticks out from the one on top of it. */
const STEP = 2.6;
const SLIP = draftBox(2, 13, 25, 21, { seed: 4, r: 2 });
const SLIP_LINE = nib(SLIP, 1.9, 3);

/** An open item is a slip; more of them lie on a pile, the number on the top one. */
export function Pile({ count }: { count: number }) {
  const slips = Math.min(PILE_MAX, count);
  return (
    <svg
      viewBox="0 0 40 36"
      className="pointer-events-none absolute left-1/2 top-1/2 h-9 w-10 -translate-x-[14.5px] -translate-y-[23.5px]"
      aria-hidden="true"
      focusable="false"
      data-slips={slips}
    >
      {Array.from({ length: slips }, (_, i) => {
        const back = (slips - 1 - i) * STEP;
        return (
          <g key={i} transform={`translate(${back} ${-back})`}>
            <path className="ink-paint ink-fill-paper" d={SLIP} />
            <path className="ink-fill-ink" d={SLIP_LINE} />
          </g>
        );
      })}
    </svg>
  );
}

const ALONG = draftLine(0, 6, 100, 6, { seed: 3, bow: 0.6 });
const UPWARD = draftLine(6, 100, 6, 0, { seed: 8, bow: 0.6 });
const RIGHT_TIP = nib(draftHead(10.6, 6, 0, 8, 3), 1.8, 3);
const UP_TIP = nib(draftHead(6, 1.4, -Math.PI / 2, 8, 8), 1.8, 8);

/** Which way there is more of it: an arrow as long as the sheet's edge, its tip never stretched. */
function Axis({ name, up = false }: { name: string; up?: boolean }) {
  return (
    <span
      className={cn(
        "pointer-events-none flex items-center font-sans text-xs font-medium text-text",
        up ? "h-full flex-col-reverse" : "w-full"
      )}
      aria-hidden="true"
    >
      <span className={up ? "rotate-180 pb-1.5 [writing-mode:vertical-rl]" : "pr-1.5"}>{name}</span>
      <svg
        viewBox={up ? "0 0 12 100" : "0 0 100 12"}
        preserveAspectRatio="none"
        className={up ? "min-h-0 w-3 flex-1" : "h-3 min-w-0 flex-1"}
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d={up ? UPWARD : ALONG}
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <svg
        viewBox="0 0 12 12"
        className={cn("h-3 w-3 shrink-0", up ? "-mb-3" : "-ml-3")}
        focusable="false"
      >
        <path className="ink-fill-ink" d={up ? UP_TIP : RIGHT_TIP} />
      </svg>
    </span>
  );
}

export function HotspotMatrix({ grid }: { grid: number[][] }) {
  return (
    // relative: words only read aloud (sr-only) keep to the table. pb and pr: room for the outline.
    <div className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] pb-0.5 pr-0.5">
      <div className="col-start-2 pb-1 pl-9 sm:pl-14">
        <Axis name="Effort" />
      </div>
      <div className="col-start-1 row-start-2 pt-9 sm:pt-12">
        <Axis name="Impact" up />
      </div>
      <table className="col-start-2 row-start-2 w-full table-fixed border-separate border-spacing-0 text-xs">
        <caption className="sr-only">
          Open debt by impact (rows, 5 at the top) and effort (columns)
        </caption>
        <thead>
          <tr>
            <th scope="col" className="h-9 w-9 p-0 sm:h-12 sm:w-14">
              <span className="sr-only">Impact</span>
              <InkArt
                drawing={FLAG_PLANTED}
                still
                rich
                className="ml-auto h-9 w-9 sm:h-12 sm:w-12"
              />
            </th>
            {EFFORTS.map((e) => (
              <th
                key={e}
                scope="col"
                className="pb-1 text-center align-bottom font-data font-normal text-sub"
              >
                E{e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {IMPACTS.map((i) => (
            <tr key={i}>
              <th scope="row" className="pr-2 text-right font-data font-normal text-sub">
                I{i}
              </th>
              {EFFORTS.map((e) => {
                const count = grid[i - 1][e - 1];
                return (
                  <td
                    key={e}
                    className={cn("relative h-12 p-0 text-center font-data", heatTone(count))}
                  >
                    {i === 5 && e === 1 && (
                      <RuledSheet rows={IMPACTS.length} columns={EFFORTS.length} />
                    )}
                    {i === 1 && e === 5 && (
                      <InkArt
                        drawing={COBWEB}
                        still
                        className={cn(
                          "pointer-events-none absolute bottom-0 right-0 h-5 w-5 sm:h-9 sm:w-9",
                          // A phone's cell has no room for the web beside a pile.
                          count > 0 && "hidden sm:block"
                        )}
                      />
                    )}
                    {count > 0 ? (
                      <>
                        <Pile count={count} />
                        <span className="relative text-sm font-semibold">{count}</span>
                      </>
                    ) : (
                      <span className="sr-only">0</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
