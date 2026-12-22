"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { COMPACT_BELOW_H } from "./amr-geometry";
import { MOTION_INVITE } from "@/lib/agent/mascot/lines";
import { maySay } from "@/lib/agent/mascot/say";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { getNotificationPrefsSnapshot } from "@/lib/stores/notification-prefs-store";
import { canFeelPhone, requestMotionPermission } from "./engine/interactions/sensors";

/** A single, optional question in Ask Amr. Closing it never starts the sensors. */
export function shouldInviteMotion(): boolean {
  const m = useMascotStore.getState();
  return (
    m.ready &&
    m.feelPhone === null &&
    !m.motionAsked &&
    canFeelPhone() &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches &&
    maySay("ask", getNotificationPrefsSnapshot(), new Date())
  );
}

export function inviteMotion(): boolean {
  if (!shouldInviteMotion()) return false;
  useMascotStore.getState().setMotionAsked();
  return true;
}

/** Called directly by the tap, including from the More menu. */
export async function allowMotion(): Promise<boolean> {
  const granted = await requestMotionPermission();
  const mascot = useMascotStore.getState();
  mascot.setFeelPhone(granted);
  if (granted) mascot.playNow("thumbsUp");
  return granted;
}

/** Mount in the panel only, never over page content. No focus or scroll capture. */
export function MotionInvite({ onAllow, pending }: { onAllow: () => void; pending: boolean }) {
  const [offered, setOffered] = useState(false);
  const choice = useMascotStore((s) => s.feelPhone);
  const short = useMediaQuery(`(max-height: ${COMPACT_BELOW_H - 1}px)`);
  useEffect(() => {
    if (!short && inviteMotion()) setOffered(true);
  }, [short]);
  if (!offered || choice !== null) return null;
  return (
    <div
      role="group"
      aria-label={MOTION_INVITE.text}
      data-amr-tilt-invite=""
      className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-card px-3 py-2 group-data-[amr-compact]/amr:hidden"
    >
      <p className="min-w-0 flex-1 basis-32 text-sm font-medium leading-tight">
        {MOTION_INVITE.text}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" size="sm" disabled={pending} onClick={onAllow}>
          {MOTION_INVITE.allow}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => useMascotStore.getState().setFeelPhone(false)}
        >
          {MOTION_INVITE.decline}
        </Button>
      </div>
    </div>
  );
}
