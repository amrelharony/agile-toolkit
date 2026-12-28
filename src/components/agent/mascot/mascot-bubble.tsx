"use client";

/**
 * What Amr says beside himself (lib/agent/mascot/bubble.ts): a speech balloon
 * with capped corners (`.balloon[data-tail]`, DNA-SPEC §6 "Amr's panel") whose
 * tail points at him (amr-geometry's bubbleTail). While he is carried the tail
 * hides, as his panel's does: it would point at the spot he left. A line fades
 * on its own after about 4 s, and stays while the pointer or focus is on it. A
 * question waits for its answer: it goes when it is answered, when his panel
 * opens (the panel holds the same choice) or when a new line replaces it.
 *
 * It stands where the moment chip does (momentChipPosition), beside where he
 * is drawn (the mascot store's `placed`, the other side when he has stepped
 * aside) and as far off his edge as he has stepped (`lift`). A moment chip or
 * his open panel has the spot first: the bubble waits, a line's clock too.
 * So does everything while `waiting` (a field on the page has a phone's
 * keyboard): he stays on the page, and what he has to say shows, its clock
 * starting then, once the field lets go. A question isn't lost meanwhile.
 *
 * For screen readers the outer region is not live (it is held still during a
 * page change). Inside it a status line holding only the words is always
 * mounted, empty between bubbles, so words are read when they appear; the
 * answers and the tap sit beside it, out of the live line. It appears as
 * drawn, with no entrance animation. Mounted once, by the mascot assistant.
 */

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { momentChipPosition } from "@/components/notify/moment-chip";
import { useMediaQuery } from "@/hooks/use-media-query";
import { MAX_ANSWERS, bubbleMs, useBubbleStore } from "@/lib/agent/mascot/bubble";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useAgentStore } from "@/lib/agent/store";
import { PHONE_MEDIA_QUERY } from "@/lib/layout/breakpoints";
import { useMomentStore } from "@/lib/notify/moment-scheduler";
import { cn } from "@/lib/utils";
import { bubbleTail, cornerAt } from "./amr-geometry";

export function MascotBubble({
  waiting = false,
}: {
  /** Hold everything back for now (a page field has a phone's keyboard); nothing is dropped. */
  waiting?: boolean;
} = {}) {
  const bubble = useBubbleStore((s) => s.current);
  const dismiss = useBubbleStore((s) => s.dismiss);
  const placed = useMascotStore((s) => s.placed);
  const lift = useMascotStore((s) => s.lift);
  const carried = useMascotStore((s) => s.drag !== null);
  const momentUp = useMomentStore((s) => s.current !== null);
  const panelOpen = useAgentStore((s) => s.open);
  const phone = useMediaQuery(PHONE_MEDIA_QUERY);
  const [held, setHeld] = useState(false);
  const statusId = useId();

  // It waits behind a moment chip, which has the spot, and his open panel.
  const line = momentUp || waiting || panelOpen ? null : bubble;

  // A line fades on its own unless held; a question has no clock.
  useEffect(() => {
    if (!line || held) return;
    const ms = bubbleMs(line);
    if (ms === null) return;
    const id = setTimeout(() => dismiss(line.id), ms);
    return () => clearTimeout(id);
  }, [line, held, dismiss]);

  // His panel opening ends a question unanswered: the panel holds the same choice.
  useEffect(() => {
    if (panelOpen && bubble?.actions?.length) dismiss(bubble.id);
  }, [panelOpen, bubble, dismiss]);

  // A new line starts un-held.
  useEffect(() => {
    setHeld(false);
  }, [line?.id]);

  const corner = cornerAt(placed);
  const tail = bubbleTail(corner, phone);
  const actions = line?.actions?.slice(0, MAX_ANSWERS) ?? [];
  const tap = line?.onTap && actions.length === 0 ? line : null;
  const hold = {
    onPointerEnter: () => setHeld(true),
    onPointerLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  };

  return (
    <div
      data-amr-bubble-region
      data-vt-hold="amr-bubble"
      style={{ position: "fixed", ...momentChipPosition(corner, phone, lift) }}
      className="pointer-events-none z-[55] max-w-[min(18rem,calc(100vw-32px))]"
    >
      {/* One element for every state, so the status line inside it is never
          remounted: a live region that arrives with its words isn't read. */}
      <div
        data-amr-bubble={line?.id}
        data-tail={line ? (carried ? "none" : tail.tail) : undefined}
        data-tail-from={line && !carried ? tail.from : undefined}
        className={
          line
            ? cn(
                "balloon pointer-events-auto flex max-w-full flex-col justify-center gap-2 px-3 py-2 font-sans text-sm text-text",
                tap && "min-h-11"
              )
            : undefined
        }
        {...(line ? hold : {})}
      >
        <p
          id={statusId}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={line ? "min-w-0 leading-snug" : undefined}
        >
          {line?.text ?? ""}
        </p>
        {tap && (
          // The whole balloon is the tap; its name is the line.
          <button
            type="button"
            aria-labelledby={statusId}
            onClick={() => {
              dismiss(tap.id, true);
              tap.onTap?.();
            }}
            className="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        )}
        {line && actions.length > 0 && (
          <div className="flex flex-wrap gap-2" data-bubble-actions="">
            {actions.map((action, i) => (
              <Button
                key={action.label}
                type="button"
                size="sm"
                variant={i === 0 ? "toolkit" : "ghost"}
                onClick={() => {
                  // The answer first, from the tap itself: it may ask the browser
                  // for a permission, which only a tap may do.
                  action.run();
                  dismiss(line.id, true);
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
