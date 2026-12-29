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
import { DaysTube } from "./guide-art";

export function SizeCheckCard({ stories }: { stories: readonly Story[] }) {
  const check = useMemo(() => sizeCheck(sizedTimes(stories)), [stories]);
  const verdict = sizeVerdict(check);
  const longest = Math.max(1, ...check.sizes.map((s) => s.maxDays));
  const stuck = new Set(check.blurred.map((b) => b.bigger.points));
  const tube = (s: SizeRow, className: string) => (
    <DaysTube
      key={s.points}
      className={className}
      points={s.points}
      shortest={s.minDays}
      typical={s.medianDays}
      longest={s.maxDays}
      scale={longest}
      stuck={stuck.has(s.points)}
    />
  );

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
          />
        ) : (
          <p className="text-sm text-text">
            All {check.n} finished stories are the same size, so there is nothing to compare.
          </p>
        )}
        {check.sizes.length > 0 && (
          <div className="space-y-3 @container">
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
                  <th scope="col" className="py-1.5 font-medium @[34rem]:w-1/2">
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
                      <div className="flex items-center gap-3">
                        <span className="w-16 shrink-0 font-data text-text">
                          {s.minDays === s.maxDays ? s.minDays : `${s.minDays} to ${s.maxDays}`}
                        </span>
                        {tube(s, "hidden flex-1 @[34rem]:block")}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* No room for the tubes in a narrow table: they stand under it, as wide as it is. */}
            <div className="@[34rem]:hidden" aria-hidden="true">
              {check.sizes.map((s) => tube(s, "block"))}
            </div>
            <p className="text-xs text-sub">
              The latest {SIZE_CHECK_LIMIT} finished stories at most, counted from start to done
              with both days included, waiting time too. Use it to talk about sizes, not to judge
              people or turn points into days.{" "}
              <Link href="/cycle-time" className="text-accent underline-offset-4 hover:underline">
                See each story in Cycle Time
              </Link>
            </p>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
