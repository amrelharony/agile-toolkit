"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The largest it is drawn, for a face read across a room. */
const LARGEST = 2;
const STEP = 0.1;
/** How much of the ring's width the time in it may take: "1:29:59" is long. */
const IN_RING = 0.85;

/**
 * In full screen the face is drawn as large as fits, up to twice its size,
 * so the agenda's name above it and the buttons below it stay on the screen
 * (a laptop's is not twice as tall as the face). At each size its lines may
 * be as wide as the screen divided by that size. Where even its own size is
 * too tall, a phone on its side, the screen scrolls. The ring gets narrower
 * with the lines, the time in it doesn't, so on a phone held upright an hour
 * or more sets the size: `data-time` lies in `data-ring`.
 *
 * Measured by hand: a transform changes no layout, and `offsetHeight` leaves
 * it out.
 */
export function useFillScreen(
  on: boolean,
  screenRef: RefObject<HTMLElement>,
  faceRef: RefObject<HTMLElement>
): void {
  /** What the size was last chosen for, so a tick of the clock measures once. */
  const chosenFor = useRef("");

  const fit = () => {
    const screen = screenRef.current;
    const face = faceRef.current;
    if (!screen || !face) return;
    if (!on) {
      if (chosenFor.current) {
        face.style.transform = "";
        face.style.maxWidth = "";
        chosenFor.current = "";
      }
      return;
    }
    const time = face.querySelector<HTMLElement>("[data-time]");
    const ring = time?.closest<HTMLElement>("[data-ring]");
    const inRing = () => !time || !ring || time.offsetWidth <= ring.offsetWidth * IN_RING;
    const width = screen.clientWidth;
    const height = screen.clientHeight;
    const now = () =>
      `${width}x${height}:${face.offsetWidth}x${face.offsetHeight}:${time?.textContent?.length}`;
    if (now() === chosenFor.current) return;
    let size = LARGEST;
    for (; size > 1; size = Math.round((size - STEP) * 10) / 10) {
      face.style.maxWidth = `${Math.floor(width / size)}px`;
      const fits = face.scrollWidth <= width / size && face.offsetHeight * size <= height;
      if (fits && inRing()) break;
    }
    if (size <= 1) face.style.maxWidth = "";
    face.style.transform = size > 1 ? `scale(${size})` : "";
    chosenFor.current = now();
  };

  // After every render: a new segment, a longer name or "Over time" may need more room.
  useIsomorphicLayoutEffect(fit);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    if (!on) return;
    const again = () => fitRef.current();
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, [on]);
}
