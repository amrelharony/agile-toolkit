/**
 * The STRIDE matrix: a ruled sheet with a service to a row and a way in to a
 * column, each column under its picture. The counts stay a table's own numbers.
 */

import { InkArt } from "@/components/ink/ink-art";
import { RuledSheet } from "@/components/ink/ruled-sheet";
import type { ThreatStride as Stride } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { STRIDE_OPTIONS } from "./stride";

/** The more threats, the darker the paper: the number says how many. */
export function coverTint(count: number): string {
  if (count <= 0) return "";
  return count === 1 ? "bg-accent/10" : count === 2 ? "bg-accent/15" : "bg-accent/20";
}

export function CoverageMatrix({
  services,
  matrix,
}: {
  services: readonly string[];
  matrix: ReadonlyMap<string, Record<Stride, number>>;
}) {
  return (
    /* A phone's columns are fixed, or a long service name pushes half of them out of sight.
       relative: a word only read aloud (sr-only) scrolls with its cell. Outside it, it
       made the page wider than a phone while presenting. pb and pr: room for the outline. */
    <div className="relative overflow-x-auto pb-0.5 pr-0.5">
      <table className="w-full min-w-[15.5rem] table-fixed border-separate border-spacing-0 text-xs font-data sm:table-auto">
        <thead>
          <tr>
            <th className="pb-2 pr-2 text-left align-bottom sm:pr-3 font-medium text-sub">
              Service
            </th>
            {STRIDE_OPTIONS.map((o) => (
              <th
                key={o.value}
                className="w-[26px] pb-2 text-center align-top font-medium text-sub sm:w-[13%] sm:min-w-[26px] sm:px-1"
                title={o.label}
              >
                <span className="flex flex-col items-center gap-0.5">
                  <InkArt drawing={o.art} still rich className="h-6 w-6 sm:h-12 sm:w-12" />
                  <span className="text-sm font-semibold text-text" aria-hidden="true">
                    {o.tag}
                  </span>
                  <span
                    className="hidden font-sans text-xs font-normal leading-tight sm:block"
                    aria-hidden="true"
                  >
                    {o.label}
                  </span>
                  <span className="sr-only">{o.label}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {services.map((service, at) => {
            const row = matrix.get(service);
            return (
              <tr key={service}>
                <th
                  scope="row"
                  className="h-10 truncate pr-2 sm:max-w-[180px] text-left sm:pr-3 font-normal text-text"
                >
                  {service}
                </th>
                {STRIDE_OPTIONS.map((o, column) => {
                  const count = row?.[o.value] ?? 0;
                  const first = at === 0 && column === 0;
                  return (
                    <td
                      key={o.value}
                      className={cn("h-10 p-0 text-center", first && "relative", coverTint(count))}
                    >
                      {first && (
                        <RuledSheet rows={services.length} columns={STRIDE_OPTIONS.length} />
                      )}
                      <span
                        className={count === 0 ? "text-sub" : "text-base font-semibold text-accent"}
                      >
                        {count === 0 ? (
                          <>
                            <span aria-hidden="true">—</span>
                            <span className="sr-only">0</span>
                          </>
                        ) : (
                          count
                        )}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
