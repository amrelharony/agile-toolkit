"use client";

import { Pause, Play } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { useDockTimer, type DockedTimer } from "@/lib/timer/dock-timer";

/**
 * Pause and Resume for the docked timer, on the page that owns it. The
 * shell hides its pill there, so a timer paused from another page had no
 * way to run on. One button that swaps its word, so focus stays on it.
 */
export function DockPauseButton({ timer }: { timer: DockedTimer }) {
  const announce = useAnnounce();
  const running = timer.endsAt !== null;
  const { pause, resume } = useDockTimer.getState();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="gap-1"
      onClick={() => {
        if (running) pause();
        else resume();
        announce(`${timer.label} timer ${running ? "paused" : "resumed"}`);
      }}
    >
      {running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      {running ? "Pause" : "Resume"}
    </Button>
  );
}
