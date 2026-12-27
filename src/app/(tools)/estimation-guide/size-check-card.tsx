"use client";

/**
 * "Do your sizes hold?": the team's finished stories by points, with the
 * days they took (lib/estimation/size-check). Read only, from the boards.
 */

import { useMemo } from "react";
import Link from "@/components/motion/transition-link";
import { Ruler } from "lucide-react";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { SectionCard } from "@/components/shared/section-card";
import {
  SIZE_CHECK_LIMIT,
  SIZE_CHECK_MIN,
  sizeCheck,
  sizedTimes,
  sizeVerdict,
  type SizeRow,
} from "@/lib/estimation/size-check";
import type { Story } from "@/lib/stores/workspace-types";

export function SizeCheckCard({ stories }: { stories: readonly Story[] }) {
  const check = useMemo(() => sizeCheck(sizedTimes(stories)), [stories]);
  const verdict = sizeVerdict(check);
  const longest = Math.max(1, ...check.sizes.map((s) => s.maxDays));

  return (
    <SectionCard title="Do your sizes hold?" icon={Ruler} className="mt-6">
      <div className="space-y-3">
        {verdict ? (
          <p className="text-sm font-medium text-text">{verdict}</p>
        ) : check.n < SIZE_CHECK_MIN ? (
          <NotEnoughData
            have={check.n}
            need={SIZE_CHECK_MIN}
            unit={["story with points", "stories with points"]}
            action="Finish"
            what="whether bigger stories take longer"
            amr
          />
        ) : (
          <p className="text-sm text-text">
            All {check.n} finished stories are the same size, so there is nothing to compare.
          </p>
        )}
        {check.sizes.length > 0 && (
          <>
            <table className="w-full text-sm">
              <caption className="sr-only">
                Days from start to done for finished stories, by points
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-sub">
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Points
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Finished
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Typical days
                  </th>
                  <th scope="col" className="py-1.5 font-medium sm:w-1/2">
                    Shortest to longest
                  </th>
                </tr>
              </thead>
              <tbody>
                {check.sizes.map((s) => (
                  <tr key={s.points} className="border-b border-border">
                    <th scope="row" className="py-2 pr-3 text-left font-data font-medium text-text">
                      {s.points}
                    </th>
                    <td className="py-2 pr-3 font-data text-text">{s.n}</td>
                    <td className="py-2 pr-3 font-data text-text">{s.medianDays}</td>
                    <td className="py-2">
                      <Span size={s} longest={longest} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-sub">
              The latest {SIZE_CHECK_LIMIT} finished stories at most, counted from start to done
              with both days included, waiting time too. Use it to talk about sizes, not to judge
              people or turn points into days.{" "}
              <Link href="/cycle-time" className="text-accent underline-offset-4 hover:underline">
                See each story in Cycle Time
              </Link>
            </p>
          </>
        )}
      </div>
    </SectionCard>
  );
}

/** "2 to 9", with a bar from the shortest to the longest and a mark at the typical one. */
function Span({ size, longest }: { size: SizeRow; longest: number }) {
  const at = (d: number) => `${(d / longest) * 100}%`;
  return (
    <div className="flex items-center gap-3">
      <span className="w-16 shrink-0 font-data text-text">
        {size.minDays === size.maxDays ? size.minDays : `${size.minDays} to ${size.maxDays}`}
      </span>
      <span
        aria-hidden="true"
        className="relative mr-1.5 hidden h-2 min-w-0 flex-1 rounded-full bg-surface-deep sm:block"
      >
        <span
          className="absolute inset-y-0 min-w-1 rounded-full bg-accent/40"
          style={{ left: at(size.minDays), width: at(size.maxDays - size.minDays) }}
        />
        <span
          className="absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-accent"
          style={{ left: at(size.medianDays) }}
        />
      </span>
    </div>
  );
}
