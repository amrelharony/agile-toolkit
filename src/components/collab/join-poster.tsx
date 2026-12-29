import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { SCAN_PHONE } from "@/lib/ink/drawings/options/collab";
import { groupRoomCode } from "@/lib/realtime/visitor-code";
import { cn } from "@/lib/utils";

/**
 * How people get into a live room, set out like a poster: the QR code on a taped
 * sheet, a phone aimed at it, and the room's code on plates. For the big screen
 * and the room chip's QR dialog.
 */

/** The sheet a QR code hangs on. The code itself stays as it is, its light margin included. */
export function QrSheet({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("ink-box taped w-full p-3", className)}>{children}</div>;
}

/** A phone held up to the code above it. Decorative: the words beside it say so. */
export function AimedPhone({ className }: { className?: string }) {
  return <InkArt drawing={SCAN_PHONE} className={cn("shrink-0", className)} />;
}

/**
 * The room's code, a plate to each group. Each group is a block of its own, so where
 * the space is too narrow for the code, "ABCD-EFGH-JKMN" breaks between groups: never
 * mid-group, and never cut off.
 */
export function CodePlates({ code, className }: { code: string; className?: string }) {
  return (
    <p className={cn("break-words font-data font-bold", className)}>
      <span className="sr-only">Room code </span>
      {groupRoomCode(code)
        .split("-")
        .map((group, i, all) => (
          <span key={i} className="mb-1.5 inline-block">
            <span className="inline-flex rounded-md border-2 border-text bg-card px-1.5 py-1 leading-none tracking-wider">
              {group}
            </span>
            {i < all.length - 1 ? "-" : ""}
          </span>
        ))}
    </p>
  );
}
