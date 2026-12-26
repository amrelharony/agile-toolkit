"use client";

import { useEffect, useState } from "react";
import { MASCOT_WAITING_URL } from "@/components/agent/mascot/mascot-asset";
import { SHEET } from "@/components/agent/mascot/engine/figure-metrics";
import { cn } from "@/lib/utils";

/** How wide Amr stands beside a balloon; the height follows the sheet's cell. */
const WIDTH = 72;
const HEIGHT = Math.round((WIDTH * SHEET.cellH) / SHEET.cellW);

/**
 * Serve just the waiting frame. The browser can fetch a lazy image that
 * is below the fold, so using the animation sheet here would load it even
 * before the first interaction. Keep the same size and Data Saver choice.
 */
export function AmrStill({ className }: { className?: string }) {
  const [saveData, setSaveData] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    setSaveData(Boolean(nav.connection?.saveData));
  }, []);
  if (saveData) return null;

  return (
    <span
      className={cn("relative block shrink-0 overflow-hidden", className)}
      style={{ width: WIDTH, height: HEIGHT }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- already packed at source resolution */}
      <img
        src={MASCOT_WAITING_URL}
        alt="Amr, waiting"
        loading="lazy"
        decoding="async"
        width={WIDTH}
        height={HEIGHT}
      />
    </span>
  );
}
