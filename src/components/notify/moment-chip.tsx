"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from "react";
import { X } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PHONE_MEDIA_QUERY } from "@/lib/layout/breakpoints";
import { APP_RAIL_VAR } from "@/lib/layout/amr-sheet";
import { useMascotStore, type MascotCorner } from "@/lib/agent/mascot/store";
import { useAgentStore } from "@/lib/agent/store";
// Not amr-geometry: the chip is in the static shell, and amr-corner has no imports.
import { cornerAt } from "@/components/agent/mascot/amr-corner";
import { CHIP_MS, useMomentStore, type MomentShown } from "@/lib/notify/moment-scheduler";
import { momentChipText } from "@/lib/notify/copy";
import { useActivityUiStore } from "@/lib/stores/activity-ui-store";
import { InkArt } from "@/components/ink/ink-art";
import { ACTIVITY_ART, NOTE } from "@/lib/ink/drawings/options/notify";

/**
 * Moments that mean something got finished: the tick on their picture, its last
 * line, is written in by hand. The picture under it is there from the start.
 */
const TICKED = new Map(
  ["achievement", "challenge"].map((kind) => {
    const art = ACTIVITY_ART[kind];
    return [
      kind,
      {
        picture: { ...art, strokes: art.strokes.slice(0, -1) },
        tick: { ...art, strokes: art.strokes.slice(-1) },
      },
    ];
  })
);

/** A horizontal swipe this long (px) dismisses the chip. */
const SWIPE_PX = 40;
/** Desktop: how far from his corner's edge the chip sits (beside his 132 px box). */
const DESKTOP_SIDE_PX = 156;

/**
 * Where the chip stands: beside Amr, wherever he's parked.
 * - Phones: just past his band (`--amr-band-bottom`, or `--amr-band-top`
 *   under the header when he's docked at the top), on his side.
 * - Larger screens: level with him, to the inside of his corner (on his left
 *   from md, counted from the app's rail, as he is).
 * `lift` is how far (px) he has stepped up off his edge (the mascot store's
 * `lift`): the spot moves off the edge with him. Anything but a positive
 * number counts as 0.
 */
export function momentChipPosition(corner: MascotCorner, phone: boolean, lift = 0): CSSProperties {
  const top = corner.startsWith("top");
  const left = corner.endsWith("Left");
  const up = Number.isFinite(lift) && lift > 0 ? lift : 0;
  if (phone) {
    return {
      ...(top
        ? { top: `calc(var(--header-h, 56px) + var(--amr-band-top, 0px) + ${8 + up}px)` }
        : {
            bottom: `calc(var(--amr-band-bottom, env(safe-area-inset-bottom, 0px)) + ${8 + up}px)`,
          }),
      ...(left ? { left: 16 } : { right: 16 }),
    };
  }
  return {
    ...(top ? { top: `calc(var(--header-h, 56px) + ${24 + up}px)` } : { bottom: 24 + up }),
    // On his left from md, past the app's rail, as he is (lib/layout/amr-sheet).
    ...(left
      ? { left: `calc(${DESKTOP_SIDE_PX}px + var(${APP_RAIL_VAR}, 0px))` }
      : { right: DESKTOP_SIDE_PX }),
  };
}

/**
 * The moment chip: "Level 8 · tap to see", beside Amr for about 4 s while he
 * cheers. Tapping it opens Activity; the X or a sideways swipe closes it.
 * It stays while hovered or focused, and appears as drawn, with no entrance
 * animation (DNA-SPEC §8), as his outside bubble does in the same spot.
 * Mounted once in app-shell.tsx; between moments only its empty live region is
 * in the page.
 *
 * It stands beside where he is drawn (the mascot store's `placed`: the other
 * side when he has stepped aside for a control) and as far off his edge as he
 * has stepped (`lift`): the same spot as his outside bubble, which waits while
 * the chip is up. When he steps up or aside, the chip goes with him.
 *
 * His open panel has that spot first: the scheduler holds a moment while
 * the panel is open (isAmrBusy), and a chip still up when it opens goes (its
 * row is in Activity), so it never sits on the panel.
 */
export function MomentChip() {
  const moment = useMomentStore((s) => s.current);
  const dismiss = useMomentStore((s) => s.dismiss);
  const placed = useMascotStore((s) => s.placed);
  const lift = useMascotStore((s) => s.lift);
  const phone = useMediaQuery(PHONE_MEDIA_QUERY);
  const openActivity = useActivityUiStore((s) => s.openActivity);
  const panelOpen = useAgentStore((s) => s.open);
  const [held, setHeld] = useState(false);
  const swipeFrom = useRef<number | null>(null);

  // His panel opening takes the spot beside him: a chip still up goes.
  useEffect(() => {
    if (panelOpen) dismiss();
  }, [panelOpen, dismiss]);

  // Fade after CHIP_MS, unless the pointer or focus is on it.
  useEffect(() => {
    if (!moment || held) return;
    const id = setTimeout(dismiss, CHIP_MS);
    return () => clearTimeout(id);
  }, [moment, held, dismiss]);

  // A new moment starts un-held.
  useEffect(() => {
    setHeld(false);
  }, [moment?.id]);

  const open = useCallback(() => {
    dismiss();
    openActivity();
  }, [dismiss, openActivity]);

  // The live region is always mounted (empty between moments), so screen
  // readers announce the chip when it appears inside it.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-moment-region
      style={{ position: "fixed", ...momentChipPosition(cornerAt(placed), phone, lift) }}
      className="pointer-events-none z-[55] max-w-[min(18rem,calc(100vw-32px))]"
    >
      {moment ? (
        <ChipBody
          moment={moment}
          open={open}
          dismiss={dismiss}
          setHeld={setHeld}
          swipeFrom={swipeFrom}
        />
      ) : null}
    </div>
  );
}

function ChipBody({
  moment,
  open,
  dismiss,
  setHeld,
  swipeFrom,
}: {
  moment: MomentShown;
  open: () => void;
  dismiss: () => void;
  setHeld: (held: boolean) => void;
  swipeFrom: MutableRefObject<number | null>;
}) {
  const text = momentChipText(moment.title);
  const ticked = TICKED.get(moment.kind);
  // Held open while the pointer or focus is on either button.
  const hold = {
    onPointerEnter: () => setHeld(true),
    onPointerLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  };

  // A small comic panel, never a pill (DNA-SPEC §4): the panel's pen corners
  // (--panel-radius: 10px at most, 4px in high contrast), and both buttons
  // squared to rounded-md, so their focus rings and hover match.
  return (
    <div
      data-moment-chip
      data-rarity={moment.rarity}
      className="pointer-events-auto flex max-w-full items-center gap-1 rounded-[var(--panel-radius)] border border-border bg-surface py-1 pl-2 pr-1 text-sm text-text shadow-lg"
    >
      <button
        type="button"
        onClick={open}
        {...hold}
        onPointerDown={(e) => {
          swipeFrom.current = e.clientX;
        }}
        onPointerUp={(e) => {
          const from = swipeFrom.current;
          swipeFrom.current = null;
          // A swipe closes it (and unmounts it, so no tap follows).
          if (from !== null && Math.abs(e.clientX - from) >= SWIPE_PX) dismiss();
        }}
        onPointerCancel={() => {
          swipeFrom.current = null;
        }}
        className="flex min-h-[44px] min-w-0 touch-pan-y items-center gap-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span className="relative h-7 w-7 shrink-0">
          <InkArt
            drawing={ticked?.picture ?? ACTIVITY_ART[moment.kind] ?? NOTE}
            still
            className="h-full w-full"
          />
          {ticked && (
            <InkArt drawing={ticked.tick} delay={120} className="absolute inset-0 h-full w-full" />
          )}
        </span>
        <span className="truncate">{text}</span>
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismiss}
        {...hold}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-sub hover:bg-accent/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
