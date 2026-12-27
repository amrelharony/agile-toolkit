"use client";

/**
 * The line a participant reads before the room has anything to show. Once
 * they are in and only the host is missing, Amr sits beside it waiting too;
 * while the room is still connecting his space is kept, so nothing below moves
 * when he comes. The line itself stays mounted: it is the live region.
 */

import type { ReactNode } from "react";
import { AmrStill } from "@/components/shared/amr-still";
import { AMR_WAITING_FOR_HOST } from "@/lib/mascot/pictures/waiting-for-host";

export function RoomWaitingLine({ waiting, children }: { waiting: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-16 items-center gap-3 sm:min-h-20">
      {waiting && <AmrStill picture={AMR_WAITING_FOR_HOST} size="sm" decorative />}
      <p role="status" className="min-w-0 text-sm text-sub">
        {children}
      </p>
    </div>
  );
}
