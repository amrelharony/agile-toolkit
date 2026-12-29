"use client";

import { MATURITY_LEVEL_LABELS } from "@/lib/constants/maturity-model";
import type { RadarPoint } from "./chart-text";
import { LevelWeb, WebKeys, type LevelAxis } from "./level-web";

/** "Latest: level 3 — Defined". A stored level can lie outside 1 to 5: its name is the nearest one's. */
const said = (when: string, level: number) =>
  `${when}: level ${level} — ${MATURITY_LEVEL_LABELS[Math.min(5, Math.max(1, Math.round(level)))]}`;

/** The latest assessment on the web of the eight dimensions, the one before it dashed, the target's ring flagged. */
export function MaturityRadar({ data }: { data: RadarPoint[] }) {
  const compared = data.some((d) => d.previous !== undefined);
  const aim = data[0]?.target;
  const axes = data.map(
    (d): LevelAxis => ({
      name: d.subject,
      level: d.latest,
      before: d.previous,
      tip: [
        d.subject,
        ...(d.previous === undefined ? [] : [said("Previous", d.previous)]),
        said("Latest", d.latest),
      ].join("\n"),
    })
  );
  return (
    <>
      <LevelWeb axes={axes} aim={aim} />
      <WebKeys
        before={compared ? "Previous" : undefined}
        now="Latest"
        aim={aim === undefined ? undefined : `Target ${aim}`}
      />
    </>
  );
}
