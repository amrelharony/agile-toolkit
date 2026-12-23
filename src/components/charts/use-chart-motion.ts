"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { DUR } from "@/lib/motion/durations";
import { isQuietNow } from "@/lib/notify/quiet-now";

/**
 * "auto" lets Recharts leave the motion out by itself under reduced motion.
 * Its own 1.5 s made a reader wait for the last figure.
 */
const DRAWS_IN = {
  isAnimationActive: "auto",
  animationDuration: DUR.data,
  // Recharts' "ease-out" is really CSS's ease-in-out and starts slowly; its
  // "ease" is the one that sets off fast and settles on the value.
  animationEasing: "ease",
} as const;

const STANDS_STILL = { ...DRAWS_IN, isAnimationActive: false } as const;

/**
 * How a chart's series draw themselves in: once, in the data's own 0.45 s,
 * easing out and stopping on the value (DNA-SPEC section 8). Spread the result
 * into every moving series.
 *
 * In a quiet context (a ceremony, presenting, Focus, quiet hours) the chart
 * appears already drawn. That is decided as it mounts and kept: Recharts draws
 * a series again from nothing when the flag turns on, so a chart that followed
 * the quiet state would redraw itself the moment a presentation ended.
 */
export function useChartMotion(): typeof DRAWS_IN | typeof STANDS_STILL {
  const pathname = usePathname();
  const [motion] = useState(() => (isQuietNow(pathname) ? STANDS_STILL : DRAWS_IN));
  return motion;
}
