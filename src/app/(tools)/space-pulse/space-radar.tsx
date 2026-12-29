"use client";

import { useId } from "react";
import { Radar } from "lucide-react";
import { RadarPlot, SeriesKey, type RadarAxis } from "@/components/charts/radar-figure";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** A ring a point, as on the cards' tracks: a 1 stands on the first ring, not in the middle. */
const RATING = { min: 0, max: 5 };

export interface RadarPulse {
  quarter: string;
  /** One rating per axis, in the axes' order. */
  values: readonly number[];
}

/**
 * The latest quarter on the web, and the quarter before it in dashes. The
 * picture is decorative: the cards over it and the table under it hold every
 * rating it shows.
 */
export function SpaceRadar({
  axes,
  latest,
  prior,
}: {
  axes: readonly RadarAxis[];
  latest?: RadarPulse;
  prior?: RadarPulse;
}) {
  const titleId = useId();
  return (
    <figure aria-labelledby={titleId} className="panel flex flex-col text-card-foreground">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2 font-display text-lg text-text">
          <HeadingIcon icon={Radar} seed="Radar" />
          <span id={titleId} className="min-w-0 break-words">
            {latest ? `Radar — ${latest.quarter}` : "Radar"}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center gap-3">
        <RadarPlot
          axes={axes}
          range={RATING}
          current={latest?.values ?? []}
          compare={prior?.values}
        />
        {latest && prior && <SeriesKey current={latest.quarter} compare={prior.quarter} />}
      </CardContent>
    </figure>
  );
}
